-- Some members may predate balance initialization. Backfill the existing
-- balance table and maintain one zero-balance record for every new member.
insert into member_balances (member_id)
select id from members
on conflict (member_id) do nothing;

create or replace function ensure_member_balance_record()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into member_balances (member_id) values (new.id)
  on conflict (member_id) do nothing;
  return new;
end; $$;

drop trigger if exists trg_members_ensure_balance on members;
create trigger trg_members_ensure_balance
  after insert on members
  for each row execute function ensure_member_balance_record();

-- Preserve the existing adjustment audit trail while allowing the operation
-- to repair a missing zero-balance row for a legacy member atomically.
create or replace function adjust_member_balance(
  p_member_id uuid, p_amount numeric, p_direction text, p_description text, p_admin_id uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_amount <= 0 or p_direction not in ('credit','debit') or coalesce(trim(p_description),'') = '' then
    raise exception 'Invalid adjustment';
  end if;
  insert into member_balances (member_id) values (p_member_id)
  on conflict (member_id) do nothing;
  perform 1 from member_balances where member_id = p_member_id for update;
  if p_direction = 'debit' and (select current_balance - pending_withdrawals from member_balances where member_id = p_member_id) < p_amount then
    raise exception 'Debit exceeds available balance';
  end if;
  update member_balances
    set current_balance = current_balance + case when p_direction = 'credit' then p_amount else -p_amount end,
        total_credits = total_credits + case when p_direction = 'credit' then p_amount else 0 end,
        total_debits = total_debits + case when p_direction = 'debit' then p_amount else 0 end,
        updated_at = now()
  where member_id = p_member_id;
  insert into member_transactions(member_id, type, amount, description, created_by)
  values(p_member_id, p_direction, p_amount, p_description, p_admin_id);
end; $$;
