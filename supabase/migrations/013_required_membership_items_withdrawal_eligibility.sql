-- Extend the existing catalog and asset-acquisition workflow. A required item
-- applies to its configured membership level, or all levels when no level is
-- specified. Only an active member_assets record linked to that product counts.
alter table catalog_products
  add column if not exists is_required_membership_item boolean not null default false;
create index if not exists idx_catalog_products_required_membership_item
  on catalog_products(is_required_membership_item, is_active, applicable_membership_level_id);

create or replace function get_member_withdrawal_item_eligibility(p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_membership_level_id uuid; v_result jsonb;
begin
  select membership_level_id into v_membership_level_id from members where id = p_member_id;
  if not found then raise exception 'Member was not found'; end if;

  with required_items as (
    select p.id, p.name
    from catalog_products p
    where p.is_active = true
      and p.is_required_membership_item = true
      and (p.applicable_membership_level_id is null or p.applicable_membership_level_id = v_membership_level_id)
  ), item_status as (
    select r.id, r.name, exists(
      select 1 from member_assets a
      where a.member_id = p_member_id
        and a.catalog_product_id = r.id
        and a.status = 'active'
    ) as acquired
    from required_items r
  )
  select jsonb_build_object(
    'eligible', coalesce(bool_and(acquired), true),
    'requiredItems', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'acquired', acquired)), '[]'::jsonb),
    'missingItems', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) filter (where not acquired), '[]'::jsonb)
  ) into v_result
  from item_status;

  return v_result;
end; $$;

-- Keep the existing atomic withdrawal/balance function and add the required
-- item check before a request or balance reservation can be created.
create or replace function create_member_withdrawal_request(
  p_member_id uuid, p_amount numeric, p_payout_account_id uuid, p_destination_details text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_available numeric; v_request_id uuid; v_eligibility jsonb;
begin
  v_eligibility := get_member_withdrawal_item_eligibility(p_member_id);
  if coalesce((v_eligibility ->> 'eligible')::boolean, false) = false then
    raise exception 'Withdrawal unavailable: required membership items have not yet been fully acquired';
  end if;
  select current_balance - pending_withdrawals into v_available
  from member_balances where member_id = p_member_id for update;
  if not found or p_amount <= 0 or p_amount > v_available then raise exception 'Withdrawal amount exceeds available balance'; end if;
  if not exists (select 1 from member_payout_accounts where id = p_payout_account_id and member_id = p_member_id) then raise exception 'Invalid payout account'; end if;
  insert into withdrawal_requests(member_id, amount, payout_account_id, destination_details)
  values(p_member_id, p_amount, p_payout_account_id, p_destination_details)
  returning id into v_request_id;
  update member_balances set pending_withdrawals = pending_withdrawals + p_amount, updated_at = now() where member_id = p_member_id;
  return v_request_id;
end; $$;
