-- Country-specific payout configuration and atomic balance operations.

alter table members add column if not exists country_code text check (country_code ~ '^[A-Z]{2}$');

create table if not exists banks (
  id uuid primary key default gen_random_uuid(),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  name text not null,
  payout_instructions text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (country_code, name)
);

create table if not exists member_payout_accounts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  bank_id uuid not null references banks(id),
  account_holder_name text not null,
  account_reference text not null,
  is_default boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_member_payout_accounts_member on member_payout_accounts(member_id);

alter table withdrawal_requests add column if not exists payout_account_id uuid references member_payout_accounts(id);

alter table banks enable row level security;
alter table member_payout_accounts enable row level security;
create policy admin_all_banks on banks for all using (is_admin()) with check (is_admin());
create policy admin_all_payout_accounts on member_payout_accounts for all using (is_admin()) with check (is_admin());

create or replace function create_member_withdrawal_request(
  p_member_id uuid, p_amount numeric, p_payout_account_id uuid, p_destination_details text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_available numeric; v_request_id uuid;
begin
  select current_balance - pending_withdrawals into v_available from member_balances where member_id = p_member_id for update;
  if not found or p_amount <= 0 or p_amount > v_available then raise exception 'Withdrawal amount exceeds available balance'; end if;
  if not exists (select 1 from member_payout_accounts where id = p_payout_account_id and member_id = p_member_id) then raise exception 'Invalid payout account'; end if;
  insert into withdrawal_requests(member_id, amount, payout_account_id, destination_details) values(p_member_id, p_amount, p_payout_account_id, p_destination_details) returning id into v_request_id;
  update member_balances set pending_withdrawals = pending_withdrawals + p_amount, updated_at = now() where member_id = p_member_id;
  return v_request_id;
end; $$;

create or replace function adjust_member_balance(
  p_member_id uuid, p_amount numeric, p_direction text, p_description text, p_admin_id uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_amount <= 0 or p_direction not in ('credit','debit') or coalesce(trim(p_description),'') = '' then raise exception 'Invalid adjustment'; end if;
  perform 1 from member_balances where member_id = p_member_id for update;
  if not found then raise exception 'Balance record not found'; end if;
  if p_direction = 'debit' and (select current_balance - pending_withdrawals from member_balances where member_id = p_member_id) < p_amount then raise exception 'Debit exceeds available balance'; end if;
  update member_balances set current_balance = current_balance + case when p_direction = 'credit' then p_amount else -p_amount end, total_credits = total_credits + case when p_direction = 'credit' then p_amount else 0 end, total_debits = total_debits + case when p_direction = 'debit' then p_amount else 0 end, updated_at = now() where member_id = p_member_id;
  insert into member_transactions(member_id,type,amount,description,created_by) values(p_member_id, p_direction, p_amount, p_description, p_admin_id);
end; $$;
