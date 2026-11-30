alter table members add column if not exists membership_deadline date;
alter table membership_deposit_requests add column if not exists request_type text not null default 'initial'
  check (request_type in ('initial','extension'));

create table if not exists membership_extension_policy (
  id boolean primary key default true check (id),
  required_amount numeric(14,2) not null default 300 check (required_amount > 0),
  extension_days integer not null default 7 check (extension_days = 7),
  initial_deposit_target numeric(14,2) not null default 300 check (initial_deposit_target > 0),
  timezone text not null default 'UTC',
  updated_at timestamptz not null default now(),
  updated_by uuid references admin_users(id)
);
insert into membership_extension_policy(id) values(true) on conflict(id) do nothing;

create or replace function get_verified_initial_deposit_total(p_member_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount),0) from membership_deposit_requests
  where member_id=p_member_id and request_type='initial' and status='completed';
$$;
revoke all on function get_verified_initial_deposit_total(uuid) from public, anon, authenticated;
grant execute on function get_verified_initial_deposit_total(uuid) to service_role;

create table if not exists membership_extensions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  qualifying_request_id uuid not null unique references membership_deposit_requests(id),
  extension_type text not null default 'one_week' check(extension_type = 'one_week'),
  extension_days integer not null default 7 check(extension_days = 7),
  original_deadline date not null,
  extended_deadline date not null,
  status text not null default 'approved' check(status in ('pending_verification','approved','rejected','expired','revoked')),
  payment_verified_at timestamptz not null default now(),
  granted_by uuid references admin_users(id),
  granted_at timestamptz not null default now(),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_membership_extensions_member on membership_extensions(member_id, granted_at desc);
create index if not exists idx_membership_extensions_status on membership_extensions(status, granted_at desc);

create table if not exists membership_extension_audit_log (
  id uuid primary key default gen_random_uuid(),
  extension_id uuid references membership_extensions(id) on delete set null,
  member_id uuid not null references members(id) on delete cascade,
  admin_id uuid references admin_users(id),
  action text not null,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz not null default now()
);

alter table membership_extension_policy enable row level security;
alter table membership_extensions enable row level security;
alter table membership_extension_audit_log enable row level security;
create policy admin_all_membership_extension_policy on membership_extension_policy for all using(is_admin()) with check(is_admin());
create policy admin_all_membership_extensions on membership_extensions for all using(is_admin()) with check(is_admin());
create policy admin_all_membership_extension_audit on membership_extension_audit_log for all using(is_admin()) with check(is_admin());

create or replace function resolve_membership_deposit_request(
  p_request_id uuid, p_resolution text, p_admin_id uuid, p_admin_notes text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_request membership_deposit_requests%rowtype;
  v_member members%rowtype;
  v_policy membership_extension_policy%rowtype;
  v_extension_id uuid;
  v_new_deadline date;
begin
  select * into v_request from membership_deposit_requests where id=p_request_id for update;
  if not found or v_request.status <> 'pending' then raise exception 'Deposit request is not pending'; end if;
  if p_resolution not in ('completed','rejected') then raise exception 'Invalid deposit resolution'; end if;
  if coalesce(trim(p_admin_notes),'') = '' and p_resolution = 'rejected' then raise exception 'A reason is required when rejecting a payment'; end if;
  select * into v_policy from membership_extension_policy where id=true;
  if v_request.request_type = 'extension' and p_resolution = 'completed' then
    perform pg_advisory_xact_lock(hashtext(lower(trim(v_request.reference))), hashtext(v_request.payment_method_id::text));
    if exists(
      select 1 from membership_deposit_requests prior
      join membership_extensions used on used.qualifying_request_id=prior.id
      where prior.id <> v_request.id and prior.payment_method_id=v_request.payment_method_id
        and lower(trim(prior.reference))=lower(trim(v_request.reference))
    ) then raise exception 'Payment reference was already used for an extension'; end if;
    select * into v_member from members where id=v_request.member_id for update;
    if v_member.membership_deadline is null then raise exception 'Set the member deadline before approving an extension'; end if;
    if v_request.amount < v_policy.required_amount then raise exception 'Verified payment is below the configured extension amount'; end if;
    if exists(select 1 from membership_extensions where qualifying_request_id=v_request.id) then raise exception 'Payment already used for an extension'; end if;
    v_new_deadline := v_member.membership_deadline + v_policy.extension_days;
  end if;
  update membership_deposit_requests set status=p_resolution, admin_notes=p_admin_notes,
    resolved_at=now(), resolved_by=p_admin_id where id=p_request_id;
  if p_resolution='completed' then
    insert into membership_deposit_balances(member_id) values(v_request.member_id) on conflict(member_id) do nothing;
    update membership_deposit_balances set current_balance=current_balance+v_request.amount,
      total_credits=total_credits+v_request.amount, updated_at=now() where member_id=v_request.member_id;
    insert into membership_deposit_transactions(member_id,amount,direction,description,reference_id,created_by)
      values(v_request.member_id,v_request.amount,'credit',case when v_request.request_type='extension' then 'Verified membership extension deposit' else 'Membership deposit received' end,v_request.id,p_admin_id);
    if v_request.request_type='extension' then
      insert into membership_extensions(member_id,qualifying_request_id,extension_days,original_deadline,extended_deadline,granted_by,admin_notes)
        values(v_request.member_id,v_request.id,v_policy.extension_days,v_member.membership_deadline,v_new_deadline,p_admin_id,p_admin_notes)
        returning id into v_extension_id;
      update members set membership_deadline=v_new_deadline, updated_at=now() where id=v_request.member_id;
      insert into membership_extension_audit_log(extension_id,member_id,admin_id,action,previous_value,new_value,reason)
        values(v_extension_id,v_request.member_id,p_admin_id,'approved',jsonb_build_object('deadline',v_member.membership_deadline),jsonb_build_object('deadline',v_new_deadline),p_admin_notes);
    end if;
  elsif v_request.request_type='extension' then
    insert into membership_extension_audit_log(member_id,admin_id,action,previous_value,new_value,reason)
      values(v_request.member_id,p_admin_id,'payment_rejected',jsonb_build_object('request_id',v_request.id),jsonb_build_object('status','rejected'),p_admin_notes);
  end if;
end; $$;

revoke all on function resolve_membership_deposit_request(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function resolve_membership_deposit_request(uuid,text,uuid,text) to service_role;
