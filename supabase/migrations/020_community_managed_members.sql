-- Community messaging and administrator-managed member accounts.
-- Member portal access remains the existing signed server session: browser
-- clients never write these tables directly; API routes scope every action.

alter table members
  add column if not exists account_source text not null default 'member'
    check (account_source in ('member', 'admin_managed', 'bulk_import')),
  add column if not exists managed_by_admin_id uuid references admin_users(id),
  add column if not exists send_as_enabled boolean not null default false;

-- Private attachment storage. Uploads/download URLs are issued only by the
-- server-scoped Community API after it verifies current membership.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-attachments', 'community-attachments', false, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-profiles', 'member-profiles', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  profile_image_path text,
  cover_image_path text,
  status text not null default 'active' check (status in ('active', 'archived')),
  settings jsonb not null default '{"allow_reactions": true, "allow_attachments": true}',
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists community_members (
  community_id uuid not null references communities(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'moderator')),
  status text not null default 'active' check (status in ('active', 'muted', 'removed')),
  joined_at timestamptz not null default now(),
  primary key (community_id, member_id)
);

create table if not exists community_messages (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities(id) on delete cascade,
  sender_member_id uuid not null references members(id),
  message_text text,
  reply_to_message_id uuid references community_messages(id),
  is_pinned boolean not null default false,
  pinned_at timestamptz,
  pinned_by uuid references admin_users(id),
  deleted_at timestamptz,
  deleted_by uuid references admin_users(id),
  deletion_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists community_message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references community_messages(id) on delete cascade,
  file_name text not null,
  mime_type text not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0),
  created_at timestamptz not null default now()
);

create table if not exists community_message_reactions (
  message_id uuid not null references community_messages(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  reaction text not null check (char_length(reaction) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, member_id, reaction)
);

create table if not exists managed_member_authorizations (
  admin_id uuid not null references admin_users(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  can_send_as boolean not null default true,
  granted_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  primary key (admin_id, member_id)
);

create table if not exists community_audit_log (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  admin_id uuid references admin_users(id),
  member_id uuid references members(id),
  community_id uuid references communities(id) on delete set null,
  message_id uuid references community_messages(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_community_members_member on community_members(member_id, status);
create index if not exists idx_community_messages_timeline on community_messages(community_id, created_at desc) where deleted_at is null;
create index if not exists idx_community_messages_sender on community_messages(sender_member_id, created_at desc);
create index if not exists idx_community_attachments_message on community_message_attachments(message_id);
create index if not exists idx_community_audit_community on community_audit_log(community_id, created_at desc);

drop trigger if exists trg_communities_updated_at on communities;
create trigger trg_communities_updated_at before update on communities for each row execute function set_updated_at();
drop trigger if exists trg_community_messages_updated_at on community_messages;
create trigger trg_community_messages_updated_at before update on community_messages for each row execute function set_updated_at();

alter table communities enable row level security;
alter table community_members enable row level security;
alter table community_messages enable row level security;
alter table community_message_attachments enable row level security;
alter table community_message_reactions enable row level security;
alter table managed_member_authorizations enable row level security;
alter table community_audit_log enable row level security;

create policy admin_all_communities on communities for all using (is_admin()) with check (is_admin());
create policy admin_all_community_members on community_members for all using (is_admin()) with check (is_admin());
create policy admin_all_community_messages on community_messages for all using (is_admin()) with check (is_admin());
create policy admin_all_community_attachments on community_message_attachments for all using (is_admin()) with check (is_admin());
create policy admin_all_community_reactions on community_message_reactions for all using (is_admin()) with check (is_admin());
create policy admin_all_managed_authorizations on managed_member_authorizations for all using (is_admin()) with check (is_admin());
create policy admin_all_community_audit on community_audit_log for all using (is_admin()) with check (is_admin());

-- These tables are intentionally listed for Supabase Realtime. The member
-- UI subscribes only after it has loaded an authorized community through its
-- server-scoped API; the API remains the authority for all writes.
alter publication supabase_realtime add table communities, community_members, community_messages, community_message_reactions;
