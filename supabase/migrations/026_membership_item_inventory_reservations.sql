alter table membership_item_purchase_requests
  add column if not exists inventory_reserved boolean not null default false;
-- Safely reserve stock for older pending requests when their full quantity remains available.
do $$
declare
  v_request record;
  v_item record;
  v_available integer;
  v_can_reserve boolean;
begin
  for v_request in
    select id, items from membership_item_purchase_requests
     where status = 'pending' and inventory_reserved = false order by requested_at, id for update
  loop
    v_can_reserve := true;
    for v_item in
      select product_id, sum(quantity)::int as quantity
        from jsonb_to_recordset(v_request.items) as x(product_id uuid, quantity int)
       where quantity > 0 group by product_id order by product_id
    loop
      select available_quantity into v_available from catalog_products where id = v_item.product_id for update;
      if not found or (v_available is not null and v_available < v_item.quantity) then
        v_can_reserve := false;
        exit;
      end if;
    end loop;
    if v_can_reserve then
      for v_item in
        select product_id, sum(quantity)::int as quantity
          from jsonb_to_recordset(v_request.items) as x(product_id uuid, quantity int)
         where quantity > 0 group by product_id order by product_id
      loop
        update catalog_products
           set available_quantity = available_quantity - v_item.quantity, updated_at = now()
         where id = v_item.product_id and available_quantity is not null;
      end loop;
      update membership_item_purchase_requests set inventory_reserved = true where id = v_request.id;
    end if;
  end loop;
end; $$;
create or replace function create_member_membership_item_purchase_request(
  p_member_id uuid, p_items jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_level uuid;
  v_balance numeric;
  v_reserved numeric;
  v_total numeric := 0;
  v_request_id uuid;
  v_item record;
  v_product catalog_products%rowtype;
  v_items jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Choose at least one item';
  end if;
  select membership_level_id into v_level from members where id = p_member_id and status = 'active';
  if not found then raise exception 'Member account is not active'; end if;

  insert into membership_deposit_balances(member_id) values (p_member_id) on conflict (member_id) do nothing;
  select current_balance into v_balance from membership_deposit_balances where member_id = p_member_id for update;
  select coalesce(sum(total_amount), 0) into v_reserved
    from membership_item_purchase_requests where member_id = p_member_id and status = 'pending';

  for v_item in
    select product_id, sum(quantity)::int as quantity
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity int)
     where quantity > 0 group by product_id
  loop
    select * into v_product from catalog_products
     where id = v_item.product_id and is_active
       and (applicable_membership_level_id is null or applicable_membership_level_id = v_level)
     for update;
    if not found then raise exception 'An item is no longer available for your membership'; end if;
    if v_product.price <= 0 then raise exception 'An item must have a positive price to use deposit balance'; end if;
    if v_product.available_quantity is not null and v_product.available_quantity < v_item.quantity then
      raise exception 'Requested item quantity is not available';
    end if;
    if exists(select 1 from member_assets where member_id=p_member_id and catalog_product_id=v_product.id and status='active') then
      raise exception 'You already own one of the requested items';
    end if;
    v_total := v_total + v_product.price * v_item.quantity;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'name', v_product.name, 'quantity', v_item.quantity,
      'unit_price', v_product.price, 'description', v_product.description, 'image_url', v_product.image_url
    ));
    if v_product.available_quantity is not null then
      update catalog_products
         set available_quantity = available_quantity - v_item.quantity, updated_at = now()
       where id = v_product.id;
    end if;
  end loop;
  if v_total <= 0 then raise exception 'Your purchase total must be positive'; end if;
  if v_balance - v_reserved < v_total then raise exception 'Your available initial deposit balance is not enough for this purchase'; end if;

  insert into membership_item_purchase_requests(member_id, items, total_amount, inventory_reserved)
    values (p_member_id, v_items, v_total, true) returning id into v_request_id;
  return v_request_id;
end; $$;

create or replace function resolve_membership_item_purchase_request(
  p_request_id uuid, p_resolution text, p_admin_id uuid, p_admin_notes text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_request membership_item_purchase_requests%rowtype;
  v_balance numeric;
  v_item record;
  v_product catalog_products%rowtype;
  v_member_level uuid;
begin
  select * into v_request from membership_item_purchase_requests where id=p_request_id for update;
  if not found or v_request.status <> 'pending' then raise exception 'Membership item purchase is not pending'; end if;
  if p_resolution not in ('approved','rejected') then raise exception 'Invalid purchase resolution'; end if;
  if p_resolution='rejected' and coalesce(trim(p_admin_notes),'')='' then raise exception 'A reason is required when rejecting a purchase'; end if;

  if p_resolution='approved' then
    select current_balance into v_balance from membership_deposit_balances where member_id=v_request.member_id for update;
    if not found or v_balance < v_request.total_amount then raise exception 'Member no longer has enough initial deposit balance'; end if;
    select membership_level_id into v_member_level from members where id=v_request.member_id and status='active' for update;
    if not found then raise exception 'Member account is not active'; end if;

    for v_item in select * from jsonb_to_recordset(v_request.items) as x(product_id uuid, name text, quantity int, unit_price numeric, description text, image_url text) loop
      select * into v_product from catalog_products where id=v_item.product_id for update;
      if not found or not v_product.is_active or (v_product.applicable_membership_level_id is not null and v_product.applicable_membership_level_id <> v_member_level) then
        raise exception 'An item is no longer available for this member';
      end if;
      if not v_request.inventory_reserved and v_product.available_quantity is not null and v_product.available_quantity < v_item.quantity then
        raise exception 'Insufficient item quantity';
      end if;
      if exists(select 1 from member_assets where member_id=v_request.member_id and catalog_product_id=v_product.id and status='active') then
        raise exception 'Member already owns one of the requested items';
      end if;
    end loop;

    update membership_deposit_balances set current_balance=current_balance-v_request.total_amount,
      total_debits=total_debits+v_request.total_amount, updated_at=now() where member_id=v_request.member_id;
    insert into membership_deposit_transactions(member_id,amount,direction,description,reference_id,created_by)
      values(v_request.member_id,v_request.total_amount,'debit','Approved item purchase from initial membership deposit',v_request.id,p_admin_id);
    for v_item in select * from jsonb_to_recordset(v_request.items) as x(product_id uuid, name text, quantity int, unit_price numeric, description text, image_url text) loop
      select * into v_product from catalog_products where id=v_item.product_id for update;
      if not v_request.inventory_reserved and v_product.available_quantity is not null then
        update catalog_products set available_quantity=available_quantity-v_item.quantity, updated_at=now() where id=v_product.id;
      end if;
      insert into member_assets(member_id,name,description,image_url,catalog_product_id,acquisition_source,status,created_by)
        select v_request.member_id,v_product.name,v_product.description,v_product.image_url,v_product.id,'purchased','active',p_admin_id
          from generate_series(1,v_item.quantity) as units(n);
      insert into member_transactions(member_id,type,amount,description,reference_id,created_by)
        values(v_request.member_id,'purchase',v_item.unit_price*v_item.quantity,'Membership deposit purchase: '||v_product.name,v_request.id,p_admin_id);
    end loop;
  elsif v_request.inventory_reserved then
    for v_item in select * from jsonb_to_recordset(v_request.items) as x(product_id uuid, name text, quantity int, unit_price numeric, description text, image_url text) loop
      update catalog_products
         set available_quantity = available_quantity + v_item.quantity, updated_at = now()
       where id = v_item.product_id and available_quantity is not null;
    end loop;
  end if;

  update membership_item_purchase_requests set status=p_resolution, admin_notes=nullif(trim(p_admin_notes),''),
    reviewed_at=now(), reviewed_by=p_admin_id where id=p_request_id;
end; $$;
