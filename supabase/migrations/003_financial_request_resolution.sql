-- Resolve member financial requests atomically and leave a transaction trail.
-- Call only from the trusted server using the service-role client after admin
-- authorization; the function records the responsible admin id explicitly.

create or replace function resolve_member_financial_request(
  p_request_type text,
  p_request_id uuid,
  p_resolution text,
  p_admin_id uuid,
  p_admin_notes text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id uuid;
  v_amount numeric(14,2);
  v_status text;
begin
  if p_request_type not in ('withdrawal', 'topup', 'donation') then
    raise exception 'Unsupported request type';
  end if;

  if p_request_type = 'withdrawal' then
    select member_id, amount, status into v_member_id, v_amount, v_status from withdrawal_requests where id = p_request_id for update;
    if not found or v_status <> 'pending' then raise exception 'Request is not pending'; end if;
    if p_resolution not in ('approved', 'rejected', 'completed') then raise exception 'Invalid withdrawal resolution'; end if;
    update withdrawal_requests set status = p_resolution, admin_notes = p_admin_notes, resolved_at = now(), resolved_by = p_admin_id where id = p_request_id;
    update member_balances set pending_withdrawals = greatest(0, pending_withdrawals - v_amount), updated_at = now() where member_id = v_member_id;
    if p_resolution in ('approved', 'completed') then
      update member_balances set current_balance = current_balance - v_amount, total_debits = total_debits + v_amount, updated_at = now() where member_id = v_member_id;
      insert into member_transactions (member_id, type, amount, description, reference_id, created_by) values (v_member_id, 'withdrawal', v_amount, 'Withdrawal ' || p_resolution, p_request_id, p_admin_id);
    end if;
  elsif p_request_type = 'topup' then
    select member_id, amount, status into v_member_id, v_amount, v_status from topup_requests where id = p_request_id for update;
    if not found or v_status <> 'pending' then raise exception 'Request is not pending'; end if;
    if p_resolution not in ('approved', 'rejected', 'completed') then raise exception 'Invalid top-up resolution'; end if;
    update topup_requests set status = p_resolution, admin_notes = p_admin_notes, resolved_at = now(), resolved_by = p_admin_id where id = p_request_id;
    if p_resolution in ('approved', 'completed') then
      update member_balances set current_balance = current_balance + v_amount, total_credits = total_credits + v_amount, updated_at = now() where member_id = v_member_id;
      insert into member_transactions (member_id, type, amount, description, reference_id, created_by) values (v_member_id, 'topup', v_amount, 'Top-up ' || p_resolution, p_request_id, p_admin_id);
    end if;
  else
    select member_id, amount, status into v_member_id, v_amount, v_status from donations where id = p_request_id for update;
    if not found or v_status <> 'pending' then raise exception 'Request is not pending'; end if;
    if p_resolution not in ('confirmed', 'rejected') then raise exception 'Invalid donation resolution'; end if;
    update donations set status = p_resolution, resolved_at = now(), resolved_by = p_admin_id where id = p_request_id;
    if p_resolution = 'confirmed' then
      insert into member_transactions (member_id, type, amount, description, reference_id, created_by) values (v_member_id, 'donation', v_amount, 'Donation confirmed', p_request_id, p_admin_id);
    end if;
  end if;
end;
$$;
