-- PWA push subscriptions, member preferences, and internal delivery history.
create table if not exists member_notification_preferences (
  member_id uuid primary key references members(id) on delete cascade,
  community_messages boolean not null default true,
  replies boolean not null default true,
  mentions boolean not null default true,
  announcements boolean not null default true,
  membership_updates boolean not null default true,
  sound_enabled boolean not null default true,
  push_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists community_notification_mutes (
  member_id uuid not null references members(id) on delete cascade,
  community_id uuid not null references communities(id) on delete cascade,
  muted_at timestamptz not null default now(),
  primary key (member_id, community_id)
);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  device_label text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  community_id uuid references communities(id) on delete set null,
  message_id uuid references community_messages(id) on delete set null,
  notification_type text not null check (notification_type in ('community_message', 'reply', 'mention', 'announcement', 'membership_update')),
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists notification_settings (
  id boolean primary key default true check (id),
  community_notifications_enabled boolean not null default true,
  announcement_notifications_enabled boolean not null default true,
  updated_by uuid references admin_users(id),
  updated_at timestamptz not null default now()
);
insert into notification_settings (id) values (true) on conflict (id) do nothing;

create index if not exists idx_push_subscriptions_member_active on push_subscriptions(member_id, active);
create index if not exists idx_notifications_member_created on notifications(member_id, created_at desc);
create index if not exists idx_notification_mutes_community on community_notification_mutes(community_id, member_id);

drop trigger if exists trg_member_notification_preferences_updated_at on member_notification_preferences;
create trigger trg_member_notification_preferences_updated_at before update on member_notification_preferences for each row execute function set_updated_at();
drop trigger if exists trg_push_subscriptions_updated_at on push_subscriptions;
create trigger trg_push_subscriptions_updated_at before update on push_subscriptions for each row execute function set_updated_at();
drop trigger if exists trg_notification_settings_updated_at on notification_settings;
create trigger trg_notification_settings_updated_at before update on notification_settings for each row execute function set_updated_at();

alter table member_notification_preferences enable row level security;
alter table community_notification_mutes enable row level security;
alter table push_subscriptions enable row level security;
alter table notifications enable row level security;
alter table notification_settings enable row level security;

create policy admin_all_notification_preferences on member_notification_preferences for all using (is_admin()) with check (is_admin());
create policy admin_all_notification_mutes on community_notification_mutes for all using (is_admin()) with check (is_admin());
create policy admin_all_push_subscriptions on push_subscriptions for all using (is_admin()) with check (is_admin());
create policy admin_all_notifications on notifications for all using (is_admin()) with check (is_admin());
create policy admin_all_notification_settings on notification_settings for all using (is_admin()) with check (is_admin());
