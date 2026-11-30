-- Withdrawals can be sent only to a member bank account or a crypto wallet.
-- Requests remain pending and reserved until an administrator approves them.
drop function if exists create_member_withdrawal_request(uuid, numeric, uuid, text);

create or replace function create_member_withdrawal_request_v2(
  p_member_id uuid,
  p_amount numeric,
  p_method text,
  p_payout_account_id uuid default null,
  p_destination_details text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_available numeric;
  v_request_id uuid;
  v_eligibility jsonb;
begin
  if p_method not in ('bank', 'crypto') then raise exception 'Choose bank or crypto withdrawal'; end if;
  if p_method = 'bank' and p_payout_account_id is null then raise exception 'Select a bank payout account'; end if;
  if p_method = 'crypto' and coalesce(trim(p_destination_details), '') = '' then raise exception 'Enter crypto payout details'; end if;
  v_eligibility := get_member_withdrawal_item_eligibility(p_member_id);
  if coalesce((v_eligibility ->> 'eligible')::boolean, false) = false then
    raise exception 'Withdrawal unavailable: required membership items have not yet been fully purchased';
  end if;
  select current_balance - pending_withdrawals into v_available
    from member_balances where member_id = p_member_id for update;
  if not found or p_amount <= 0 or p_amount > v_available then raise exception 'Withdrawal amount exceeds available balance'; end if;
  if p_method = 'bank' and not exists (
    select 1 from member_payout_accounts where id = p_payout_account_id and member_id = p_member_id
  ) then raise exception 'Invalid payout account'; end if;
  insert into withdrawal_requests(member_id, amount, method, payout_account_id, destination_details)
    values (p_member_id, p_amount, p_method, p_payout_account_id, p_destination_details)
    returning id into v_request_id;
  update member_balances set pending_withdrawals = pending_withdrawals + p_amount, updated_at = now()
    where member_id = p_member_id;
  return v_request_id;
end;
$$;

revoke all on function create_member_withdrawal_request_v2(uuid, numeric, text, uuid, text) from public, anon, authenticated;
grant execute on function create_member_withdrawal_request_v2(uuid, numeric, text, uuid, text) to service_role;
