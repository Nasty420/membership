-- Keep the membership savings balance separate from the general member wallet.
create table if not exists membership_deposit_balances (
  member_id uuid primary key references members(id) on delete cascade,
  current_balance numeric(14,2) not null default 0 check (current_balance >= 0),
  total_credits numeric(14,2) not null default 0,
  total_debits numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists membership_deposit_transactions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  direction text not null check (direction in ('credit','debit')),
  description text not null,
  reference_id uuid,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_membership_deposit_transactions_member
  on membership_deposit_transactions(member_id, created_at desc);

create table if not exists membership_deposit_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  payment_method_id uuid not null references payment_methods(id),
  reference text not null,
  receipt_storage_path text not null,
  status text not null default 'pending' check (status in ('pending','completed','rejected')),
  admin_notes text,
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references admin_users(id)
);
create index if not exists idx_membership_deposit_requests_review
  on membership_deposit_requests(status, requested_at);
create index if not exists idx_membership_deposit_requests_member
  on membership_deposit_requests(member_id, requested_at desc);

alter table topup_requests add column if not exists payment_method_id uuid references payment_methods(id);
alter table topup_requests add column if not exists receipt_storage_path text;

insert into membership_deposit_balances(member_id)
select id from members on conflict(member_id) do nothing;

create or replace function ensure_membership_deposit_balance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into membership_deposit_balances(member_id) values(new.id)
  on conflict(member_id) do nothing;
  return new;
end; $$;
drop trigger if exists trg_members_ensure_membership_deposit_balance on members;
create trigger trg_members_ensure_membership_deposit_balance after insert on members
for each row execute function ensure_membership_deposit_balance();

create or replace function adjust_membership_deposit_balance(
  p_member_id uuid, p_amount numeric, p_direction text, p_description text, p_admin_id uuid
) returns void language plpgsql security definer set search_path = public as $$
declare v_balance numeric;
begin
  if p_amount is null or p_amount <= 0 or p_direction is null or p_direction not in ('credit','debit') or coalesce(trim(p_description),'') = '' then
    raise exception 'Invalid adjustment';
  end if;
  insert into membership_deposit_balances(member_id) values(p_member_id) on conflict(member_id) do nothing;
  select current_balance into v_balance from membership_deposit_balances where member_id=p_member_id for update;
  if p_direction='debit' and v_balance < p_amount then raise exception 'Debit exceeds membership deposit balance'; end if;
  update membership_deposit_balances set
    current_balance = current_balance + case when p_direction='credit' then p_amount else -p_amount end,
    total_credits = total_credits + case when p_direction='credit' then p_amount else 0 end,
    total_debits = total_debits + case when p_direction='debit' then p_amount else 0 end,
    updated_at=now() where member_id=p_member_id;
  insert into membership_deposit_transactions(member_id,amount,direction,description,created_by)
    values(p_member_id,p_amount,p_direction,trim(p_description),p_admin_id);
end; $$;

create or replace function resolve_membership_deposit_request(
  p_request_id uuid, p_resolution text, p_admin_id uuid, p_admin_notes text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_request membership_deposit_requests%rowtype;
begin
  select * into v_request from membership_deposit_requests where id=p_request_id for update;
  if not found or v_request.status <> 'pending' then raise exception 'Deposit request is not pending'; end if;
  if p_resolution not in ('completed','rejected') then raise exception 'Invalid deposit resolution'; end if;
  update membership_deposit_requests set status=p_resolution, admin_notes=p_admin_notes,
    resolved_at=now(), resolved_by=p_admin_id where id=p_request_id;
  if p_resolution='completed' then
    insert into membership_deposit_balances(member_id) values(v_request.member_id) on conflict(member_id) do nothing;
    update membership_deposit_balances set current_balance=current_balance+v_request.amount,
      total_credits=total_credits+v_request.amount, updated_at=now() where member_id=v_request.member_id;
    insert into membership_deposit_transactions(member_id,amount,direction,description,reference_id,created_by)
      values(v_request.member_id,v_request.amount,'credit','Membership deposit received',v_request.id,p_admin_id);
  end if;
end; $$;

alter table membership_deposit_balances enable row level security;
alter table membership_deposit_transactions enable row level security;
alter table membership_deposit_requests enable row level security;
create policy admin_all_membership_deposit_balances on membership_deposit_balances for all using(is_admin()) with check(is_admin());
create policy admin_all_membership_deposit_transactions on membership_deposit_transactions for all using(is_admin()) with check(is_admin());
create policy admin_all_membership_deposit_requests on membership_deposit_requests for all using(is_admin()) with check(is_admin());

revoke all on function adjust_membership_deposit_balance(uuid,numeric,text,text,uuid) from public, anon, authenticated;
revoke all on function resolve_membership_deposit_request(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function adjust_membership_deposit_balance(uuid,numeric,text,text,uuid) to service_role;
grant execute on function resolve_membership_deposit_request(uuid,text,uuid,text) to service_role;
