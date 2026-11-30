-- Complete the existing investment workflow without adding a second wallet,
-- balance, or transaction ledger. Opportunities remain administrator-managed
-- and projections are explicitly non-guaranteed.

alter table investment_opportunities
  add column if not exists maximum_investment numeric(14,2) check (maximum_investment is null or maximum_investment > 0),
  add column if not exists project_objectives text,
  add column if not exists distribution_frequency text,
  add column if not exists terms_and_conditions text,
  add column if not exists risk_disclosure text,
  add constraint investment_opportunities_maximum_check check (maximum_investment is null or maximum_investment >= minimum_investment);

create table if not exists investment_documents (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references investment_opportunities(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 160),
  storage_path text not null unique,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_investment_documents_opportunity on investment_documents(opportunity_id);

alter table member_investments
  add column if not exists funding_source text not null default 'member_balance',
  add column if not exists submission_key uuid unique,
  add column if not exists updated_at timestamptz not null default now();

alter table member_investments drop constraint if exists member_investments_status_check;
alter table member_investments add constraint member_investments_status_check check (
  status in ('pending','confirmed','active','approaching_maturity','matured','awaiting_settlement','settled','cancelled','rejected')
);

create table if not exists investment_status_history (
  id uuid primary key default gen_random_uuid(),
  member_investment_id uuid not null references member_investments(id) on delete cascade,
  old_status text,
  new_status text not null,
  note text,
  changed_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_investment_status_history_investment on investment_status_history(member_investment_id, created_at desc);

alter table investment_documents enable row level security;
alter table investment_status_history enable row level security;
create policy admin_all_investment_documents on investment_documents for all using (is_admin()) with check (is_admin());
create policy admin_all_investment_status_history on investment_status_history for all using (is_admin()) with check (is_admin());

drop trigger if exists trg_member_investments_updated_at on member_investments;
create trigger trg_member_investments_updated_at before update on member_investments for each row execute function set_updated_at();

-- The client submits an opaque UUID key. It is only used to make a retry of
-- the same request safe; values and balances are always revalidated here.
drop function if exists create_member_investment(uuid, uuid, numeric);
create or replace function create_member_investment(
  p_member_id uuid,
  p_opportunity_id uuid,
  p_amount numeric,
  p_submission_key uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_minimum numeric; v_maximum numeric; v_target numeric; v_status text;
  v_matures_on date; v_rate numeric; v_available numeric; v_raised numeric;
  v_id uuid;
begin
  if p_amount <= 0 then raise exception 'Investment amount must be positive'; end if;
  if p_submission_key is null then raise exception 'A submission key is required'; end if;

  select id into v_id from member_investments
  where member_id = p_member_id and submission_key = p_submission_key;
  if found then return v_id; end if;

  select minimum_investment, maximum_investment, target_amount, project_status,
         matures_on, projected_return_rate
    into v_minimum, v_maximum, v_target, v_status, v_matures_on, v_rate
  from investment_opportunities
  where id = p_opportunity_id and is_active = true
  for update;
  if not found or v_status <> 'open' then raise exception 'Investment opportunity is not available'; end if;
  if p_amount < v_minimum then raise exception 'Investment amount is below the minimum'; end if;
  if v_maximum is not null and p_amount > v_maximum then raise exception 'Investment amount exceeds the maximum'; end if;

  select coalesce(sum(amount), 0) into v_raised from member_investments
  where opportunity_id = p_opportunity_id and status not in ('cancelled', 'rejected');
  if v_target is not null and v_raised + p_amount > v_target then raise exception 'Investment target has already been reached'; end if;

  select current_balance - pending_withdrawals into v_available
  from member_balances where member_id = p_member_id for update;
  if not found or v_available < p_amount then raise exception 'Insufficient available balance'; end if;

  update member_balances
    set current_balance = current_balance - p_amount,
        total_debits = total_debits + p_amount,
        updated_at = now()
  where member_id = p_member_id;

  insert into member_investments (
    member_id, opportunity_id, amount, projected_value, maturity_date,
    status, funding_source, submission_key
  ) values (
    p_member_id, p_opportunity_id, p_amount,
    case when v_rate is null then null else p_amount * (1 + v_rate) end,
    v_matures_on, 'pending', 'member_balance', p_submission_key
  ) returning id into v_id;

  insert into member_transactions(member_id, type, amount, description, reference_id)
  values (p_member_id, 'investment', p_amount, 'Investment contribution pending review', v_id);
  insert into investment_status_history(member_investment_id, new_status, note)
  values (v_id, 'pending', 'Investment submitted by member.');
  return v_id;
end; $$;

create or replace function update_member_investment_status(
  p_investment_id uuid, p_status text, p_admin_id uuid, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if p_status not in ('pending','confirmed','active','approaching_maturity','matured','awaiting_settlement','cancelled','rejected') then
    raise exception 'Invalid investment status';
  end if;
  select status into v_old from member_investments where id = p_investment_id for update;
  if not found then raise exception 'Investment record was not found'; end if;
  if v_old = 'settled' then raise exception 'A settled investment cannot be changed'; end if;
  update member_investments set status = p_status where id = p_investment_id;
  insert into investment_status_history(member_investment_id, old_status, new_status, note, changed_by)
  values (p_investment_id, v_old, p_status, nullif(trim(coalesce(p_note, '')), ''), p_admin_id);
end; $$;

-- Settlement is explicitly administrator-reviewed. No projected earnings are
-- automatically credited: the administrator supplies the verified amount.
create or replace function settle_member_investment(
  p_investment_id uuid, p_settlement_amount numeric, p_admin_id uuid, p_note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_investment member_investments%rowtype;
begin
  if p_settlement_amount < 0 then raise exception 'Settlement amount cannot be negative'; end if;
  select * into v_investment from member_investments where id = p_investment_id for update;
  if not found then raise exception 'Investment record was not found'; end if;
  if v_investment.status not in ('matured', 'awaiting_settlement') then raise exception 'Only matured investments can be settled'; end if;
  update member_balances set current_balance = current_balance + p_settlement_amount,
    total_credits = total_credits + p_settlement_amount, updated_at = now()
  where member_id = v_investment.member_id;
  if not found then raise exception 'Member balance was not found'; end if;
  update member_investments set status = 'settled' where id = p_investment_id;
  insert into member_transactions(member_id, type, amount, description, reference_id, created_by)
  values (v_investment.member_id, 'credit', p_settlement_amount, 'Investment settlement', p_investment_id, p_admin_id);
  insert into investment_status_history(member_investment_id, old_status, new_status, note, changed_by)
  values (p_investment_id, v_investment.status, 'settled', nullif(trim(coalesce(p_note, '')), ''), p_admin_id);
end; $$;
