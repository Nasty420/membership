-- Administrator-set action windows are explicit, auditable notices. They do
-- not automatically terminate accounts: an administrator must make that
-- separate decision after the member has had the stated time to act.
create table if not exists member_action_warnings (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  termination_at timestamptz not null,
  note text not null check (char_length(trim(note)) between 1 and 1000),
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references admin_users(id)
);

create unique index if not exists idx_member_action_warnings_open_member
  on member_action_warnings(member_id) where resolved_at is null;
create index if not exists idx_member_action_warnings_open_deadline
  on member_action_warnings(termination_at) where resolved_at is null;

alter table member_action_warnings enable row level security;
create policy admin_all_member_action_warnings on member_action_warnings
  for all using (is_admin()) with check (is_admin());

alter table community_members drop constraint if exists community_members_status_check;
alter table community_members add constraint community_members_status_check
  check (status in ('active', 'muted', 'suspended', 'removed'));
