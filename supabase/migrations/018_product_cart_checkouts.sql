create table if not exists product_cart_checkouts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  payment_method_id uuid not null references payment_methods(id),
  total_amount numeric(14,2) not null check (total_amount > 0),
  reference text not null,
  receipt_storage_path text not null,
  status text not null default 'payment_submitted' check (status in ('payment_submitted','verified','rejected','refunded')),
  admin_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references admin_users(id)
);
create index if not exists idx_product_cart_checkouts_review on product_cart_checkouts(status, submitted_at);
alter table product_orders add column if not exists checkout_id uuid references product_cart_checkouts(id) on delete set null;
create index if not exists idx_product_orders_checkout on product_orders(checkout_id);
alter table product_cart_checkouts enable row level security;
create policy admin_all_product_cart_checkouts on product_cart_checkouts for all using (is_admin()) with check (is_admin());

create or replace function create_member_product_cart_checkout(p_member_id uuid, p_items jsonb, p_payment_method_id uuid, p_reference text, p_receipt_storage_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_level uuid; v_checkout_id uuid; v_total numeric := 0; v_item record; v_product catalog_products%rowtype;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Your cart is empty'; end if;
  if nullif(trim(p_reference), '') is null or nullif(trim(p_receipt_storage_path), '') is null then raise exception 'Payment reference and receipt are required'; end if;
  if not exists (select 1 from payment_methods where id = p_payment_method_id and is_active) then raise exception 'Payment method is not available'; end if;
  select membership_level_id into v_level from members where id = p_member_id;
  if not found then raise exception 'Member not found'; end if;
  for v_item in select product_id, sum(quantity)::int as quantity from jsonb_to_recordset(p_items) as x(product_id uuid, quantity int) where quantity > 0 group by product_id loop
    select * into v_product from catalog_products where id = v_item.product_id and is_active and (applicable_membership_level_id is null or applicable_membership_level_id = v_level) for update;
    if not found then raise exception 'An item in your cart is no longer available'; end if;
    if v_product.available_quantity is not null and v_product.available_quantity < v_item.quantity then raise exception 'Requested quantity is not available'; end if;
    v_total := v_total + v_product.price * v_item.quantity;
  end loop;
  if v_total <= 0 then raise exception 'Your cart total must be positive'; end if;
  insert into product_cart_checkouts(member_id, payment_method_id, total_amount, reference, receipt_storage_path) values (p_member_id, p_payment_method_id, v_total, trim(p_reference), p_receipt_storage_path) returning id into v_checkout_id;
  for v_item in select product_id, sum(quantity)::int as quantity from jsonb_to_recordset(p_items) as x(product_id uuid, quantity int) where quantity > 0 group by product_id loop
    select * into v_product from catalog_products where id = v_item.product_id;
    insert into product_orders(member_id, product_id, quantity, unit_price, checkout_id, status) values (p_member_id, v_product.id, v_item.quantity, v_product.price, v_checkout_id, 'payment_submitted');
  end loop;
  return v_checkout_id;
end; $$;

create or replace function resolve_product_cart_checkout(p_checkout_id uuid, p_resolution text, p_admin_id uuid, p_admin_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_checkout product_cart_checkouts%rowtype; v_order product_orders%rowtype; v_product catalog_products%rowtype;
begin
  select * into v_checkout from product_cart_checkouts where id = p_checkout_id for update;
  if not found or v_checkout.status <> 'payment_submitted' then raise exception 'Checkout is not pending'; end if;
  if p_resolution not in ('verified','rejected','refunded') then raise exception 'Invalid checkout resolution'; end if;
  update product_cart_checkouts set status = p_resolution, admin_notes = p_admin_notes, reviewed_at = now(), reviewed_by = p_admin_id where id = p_checkout_id;
  for v_order in select * from product_orders where checkout_id = p_checkout_id for update loop
    if p_resolution = 'verified' then
      select * into v_product from catalog_products where id = v_order.product_id for update;
      if not found or not v_product.is_active or (v_product.available_quantity is not null and v_product.available_quantity < v_order.quantity) then raise exception 'Insufficient product availability'; end if;
      if v_product.available_quantity is not null then update catalog_products set available_quantity = available_quantity - v_order.quantity, updated_at = now() where id = v_product.id; end if;
      update product_orders set status = 'paid', updated_at = now() where id = v_order.id;
      insert into member_assets(member_id,name,description,image_url,catalog_product_id,acquisition_source,created_by) values(v_order.member_id,v_product.name,v_product.description,v_product.image_url,v_product.id,'purchased',p_admin_id);
      insert into member_transactions(member_id,type,amount,description,reference_id,created_by) values(v_order.member_id,'purchase',v_order.unit_price*v_order.quantity,'Cart payment verified: ' || v_product.name,v_order.id,p_admin_id);
    else
      update product_orders set status = case when p_resolution = 'refunded' then 'refunded' else 'rejected' end, updated_at = now() where id = v_order.id;
    end if;
  end loop;
end; $$;
