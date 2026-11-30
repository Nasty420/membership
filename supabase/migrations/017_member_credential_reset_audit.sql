-- Records administrative credential resets without ever storing a password,
-- PIN, hash, or salt in the audit trail.
create table if not exists member_credential_reset_audit_log (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  admin_id uuid not null references admin_users(id),
  credential_type text not null check (credential_type in ('password', 'pin')),
  action text not null check (action in ('set', 'reset')),
  created_at timestamptz not null default now()
);

create index if not exists idx_member_credential_reset_audit_member_created
  on member_credential_reset_audit_log (member_id, created_at desc);

alter table member_credential_reset_audit_log enable row level security;

create policy admin_all_member_credential_reset_audit_log
  on member_credential_reset_audit_log for all
  using (is_admin()) with check (is_admin());

comment on table member_credential_reset_audit_log is
  'Administrative member credential set/reset audit. Credential values and verifiers are never stored here.';
