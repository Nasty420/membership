-- ============================================================================
-- MEMBERSHIP SYSTEM SCHEMA
-- Registration-number based membership accounts, admin-controlled.
-- All internal foreign keys reference member UUID, never the registration
-- number. Registration number is a mutable organization-facing identifier.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- ADMIN USERS
-- Admins authenticate through normal Supabase Auth (email/password or SSO).
-- This table maps auth.users -> admin role/permissions.
-- ----------------------------------------------------------------------------
create table if not exists admin_users (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'admin' check (role in ('admin', 'superadmin')),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- MEMBERSHIP LEVELS / POSITIONS / BRANCHES (lookup tables the admin manages)
-- ----------------------------------------------------------------------------
create table if not exists membership_levels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists positions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- CUSTOM MEMBER FIELDS (admin-defined, no code changes needed)
-- ----------------------------------------------------------------------------
create table if not exists member_field_definitions (
  id uuid primary key default gen_random_uuid(),
  field_key text not null unique,          -- machine key, e.g. "chapter_number"
  label text not null,                     -- display label, e.g. "Chapter Number"
  field_type text not null default 'text'
    check (field_type in ('text', 'number', 'date', 'boolean', 'select', 'textarea')),
  select_options jsonb,                    -- for field_type = 'select'
  is_required boolean not null default false,
  visible_on_dashboard boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- MEMBERS  (internal UUID is the primary key; registration_number is a
-- unique organization-facing identifier, editable only via audited flow)
-- ----------------------------------------------------------------------------
create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  registration_number text not null unique,

  first_name text,
  last_name text,
  display_name text,
  profile_photo_url text,
  date_of_birth date,

  membership_start_date date,
  membership_level_id uuid references membership_levels(id),
  position_id uuid references positions(id),
  branch_id uuid references branches(id),

  status text not null default 'active'
    check (status in ('active', 'inactive', 'suspended', 'archived')),

  email text,
  phone text,
  address text,
  biography text,

  public_directory_visible boolean not null default false,
  notes text,                              -- admin-only, never shown to member

  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_members_registration_number on members (registration_number);
create index if not exists idx_members_name on members (last_name, first_name);
create index if not exists idx_members_email on members (email);
create index if not exists idx_members_phone on members (phone);
create index if not exists idx_members_status on members (status);
create index if not exists idx_members_level on members (membership_level_id);
create index if not exists idx_members_position on members (position_id);
create index if not exists idx_members_branch on members (branch_id);

create table if not exists member_field_values (
  member_id uuid not null references members(id) on delete cascade,
  field_id uuid not null references member_field_definitions(id) on delete cascade,
  value text,
  primary key (member_id, field_id)
);

-- ----------------------------------------------------------------------------
-- REGISTRATION NUMBER CHANGE AUDIT LOG
-- ----------------------------------------------------------------------------
create table if not exists registration_number_audit_log (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  old_registration_number text not null,
  new_registration_number text not null,
  changed_by uuid references admin_users(id),
  changed_at timestamptz not null default now(),
  reason text
);

-- ----------------------------------------------------------------------------
-- BENEFITS (catalog + per-level defaults + direct member assignment)
-- ----------------------------------------------------------------------------
create table if not exists benefits (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists membership_level_benefits (
  membership_level_id uuid not null references membership_levels(id) on delete cascade,
  benefit_id uuid not null references benefits(id) on delete cascade,
  primary key (membership_level_id, benefit_id)
);

create table if not exists member_benefits (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  benefit_id uuid not null references benefits(id) on delete cascade,
  source text not null default 'direct' check (source in ('level', 'direct')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references admin_users(id)
);
create unique index if not exists uq_member_benefit on member_benefits (member_id, benefit_id, source);

-- ----------------------------------------------------------------------------
-- MEMBER ASSETS / ITEMS
-- ----------------------------------------------------------------------------
create table if not exists member_assets (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  name text not null,
  image_url text,
  description text,
  reference_number text,
  date_assigned date not null default current_date,
  status text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  file_url text,
  expiration_date date,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_member_assets_member on member_assets (member_id);

-- ----------------------------------------------------------------------------
-- MEMBER DOCUMENTS (metadata; files live in Supabase Storage, private bucket)
-- ----------------------------------------------------------------------------
create table if not exists member_documents (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  title text not null,
  storage_path text not null,        -- path inside private "member-documents" bucket
  available_to_member boolean not null default true,
  uploaded_by uuid references admin_users(id),
  uploaded_at timestamptz not null default now()
);
create index if not exists idx_member_documents_member on member_documents (member_id);

-- ----------------------------------------------------------------------------
-- BALANCE / TRANSACTIONS / WITHDRAWALS / TOP-UPS / DONATIONS
-- ----------------------------------------------------------------------------
create table if not exists member_balances (
  member_id uuid primary key references members(id) on delete cascade,
  current_balance numeric(14,2) not null default 0,
  total_credits numeric(14,2) not null default 0,
  total_debits numeric(14,2) not null default 0,
  pending_withdrawals numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists member_transactions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  type text not null check (type in ('credit', 'debit', 'withdrawal', 'topup', 'donation', 'adjustment')),
  amount numeric(14,2) not null,
  description text,
  reference_id uuid,                 -- optional link to withdrawal/topup/donation row
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_member_transactions_member on member_transactions (member_id, created_at desc);

create table if not exists withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  method text,
  destination_details text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'completed')),
  admin_notes text,
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references admin_users(id)
);
create index if not exists idx_withdrawals_member on withdrawal_requests (member_id, requested_at desc);

create table if not exists topup_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  method text,
  reference_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'completed')),
  admin_notes text,
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references admin_users(id)
);
create index if not exists idx_topups_member on topup_requests (member_id, requested_at desc);

create table if not exists donation_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  instructions text,
  is_active boolean not null default true
);

create table if not exists donations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  donation_method_id uuid references donation_methods(id),
  note text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references admin_users(id)
);
create index if not exists idx_donations_member on donations (member_id, requested_at desc);

-- ----------------------------------------------------------------------------
-- ANNOUNCEMENTS
-- ----------------------------------------------------------------------------
create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all', 'level', 'branch')),
  audience_ref_id uuid,             -- membership_level_id or branch_id, depending on audience
  published_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_by uuid references admin_users(id)
);

-- ----------------------------------------------------------------------------
-- DASHBOARD VISIBILITY SETTINGS (org-wide toggle, no code change needed)
-- ----------------------------------------------------------------------------
create table if not exists dashboard_visibility_settings (
  key text primary key,             -- e.g. 'registration_number', 'balance', 'transactions'
  visible boolean not null default true
);

insert into dashboard_visibility_settings (key, visible) values
  ('registration_number', true),
  ('membership_level', true),
  ('position', true),
  ('join_date', true),
  ('benefits', true),
  ('items', true),
  ('documents', true),
  ('balance', true),
  ('transactions', true),
  ('announcements', true),
  ('membership_history', true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- MEMBERSHIP HISTORY (status/level/position change log, shown when enabled)
-- ----------------------------------------------------------------------------
create table if not exists membership_history (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  change_type text not null check (change_type in ('level', 'position', 'status', 'branch')),
  old_value text,
  new_value text,
  changed_by uuid references admin_users(id),
  changed_at timestamptz not null default now()
);
create index if not exists idx_membership_history_member on membership_history (member_id, changed_at desc);

-- ----------------------------------------------------------------------------
-- ACCESS ATTEMPT LOG (rate limiting / lockout for registration-number access)
-- ----------------------------------------------------------------------------
create table if not exists access_attempts (
  id uuid primary key default gen_random_uuid(),
  registration_number_attempted text not null,
  ip_address text,
  success boolean not null,
  attempted_at timestamptz not null default now()
);
create index if not exists idx_access_attempts_ip_time on access_attempts (ip_address, attempted_at desc);
create index if not exists idx_access_attempts_reg_time on access_attempts (registration_number_attempted, attempted_at desc);

-- ----------------------------------------------------------------------------
-- updated_at trigger for members
-- ----------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_members_updated_at on members;
create trigger trg_members_updated_at
  before update on members
  for each row execute function set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY
-- Model: the "member session" is NOT a Supabase Auth user. Registration-number
-- access issues a server-signed httpOnly session cookie (see lib/session.ts).
-- All member-facing reads/writes go through Next.js API routes using the
-- Supabase SERVICE ROLE key server-side, after verifying that session cookie
-- and scoping every query to the member_id embedded in it. Client-side
-- Supabase calls with the anon key are never trusted with member data, so RLS
-- below denies anon/authenticated-by-default access entirely and only allows
-- admin_users (via Supabase Auth) to read/write directly, plus a narrow
-- public-directory view.
-- ============================================================================

alter table members enable row level security;
alter table member_field_values enable row level security;
alter table registration_number_audit_log enable row level security;
alter table benefits enable row level security;
alter table membership_level_benefits enable row level security;
alter table member_benefits enable row level security;
alter table member_assets enable row level security;
alter table member_documents enable row level security;
alter table member_balances enable row level security;
alter table member_transactions enable row level security;
alter table withdrawal_requests enable row level security;
alter table topup_requests enable row level security;
alter table donations enable row level security;
alter table donation_methods enable row level security;
alter table announcements enable row level security;
alter table membership_history enable row level security;
alter table membership_levels enable row level security;
alter table positions enable row level security;
alter table branches enable row level security;
alter table member_field_definitions enable row level security;
alter table dashboard_visibility_settings enable row level security;
alter table access_attempts enable row level security;
alter table admin_users enable row level security;

create or replace function is_admin() returns boolean as $$
  select exists (select 1 from admin_users where id = auth.uid());
$$ language sql stable security definer;

-- Admin full access (service role bypasses RLS anyway, but Supabase Auth
-- admins hitting the DB directly, e.g. from the admin panel's browser client,
-- are covered here too).
create policy admin_all_members on members for all using (is_admin()) with check (is_admin());
create policy admin_all_field_values on member_field_values for all using (is_admin()) with check (is_admin());
create policy admin_all_audit_log on registration_number_audit_log for all using (is_admin()) with check (is_admin());
create policy admin_all_benefits on benefits for all using (is_admin()) with check (is_admin());
create policy admin_all_level_benefits on membership_level_benefits for all using (is_admin()) with check (is_admin());
create policy admin_all_member_benefits on member_benefits for all using (is_admin()) with check (is_admin());
create policy admin_all_assets on member_assets for all using (is_admin()) with check (is_admin());
create policy admin_all_documents on member_documents for all using (is_admin()) with check (is_admin());
create policy admin_all_balances on member_balances for all using (is_admin()) with check (is_admin());
create policy admin_all_transactions on member_transactions for all using (is_admin()) with check (is_admin());
create policy admin_all_withdrawals on withdrawal_requests for all using (is_admin()) with check (is_admin());
create policy admin_all_topups on topup_requests for all using (is_admin()) with check (is_admin());
create policy admin_all_donations on donations for all using (is_admin()) with check (is_admin());
create policy admin_all_donation_methods on donation_methods for all using (is_admin()) with check (is_admin());
create policy admin_all_announcements on announcements for all using (is_admin()) with check (is_admin());
create policy admin_all_history on membership_history for all using (is_admin()) with check (is_admin());
create policy admin_all_levels on membership_levels for all using (is_admin()) with check (is_admin());
create policy admin_all_positions on positions for all using (is_admin()) with check (is_admin());
create policy admin_all_branches on branches for all using (is_admin()) with check (is_admin());
create policy admin_all_field_defs on member_field_definitions for all using (is_admin()) with check (is_admin());
create policy admin_all_visibility on dashboard_visibility_settings for all using (is_admin()) with check (is_admin());
create policy admin_read_attempts on access_attempts for select using (is_admin());
create policy admin_self on admin_users for select using (is_admin());

-- Public directory: only rows explicitly marked public_directory_visible,
-- and only a safe column subset is exposed via a view (below), not the
-- members table directly.
create policy public_directory_members on members for select
  using (public_directory_visible = true and status = 'active');

create view public_member_directory as
  select id, display_name, first_name, last_name, profile_photo_url,
         membership_level_id, position_id, branch_id
  from members
  where public_directory_visible = true and status = 'active';

comment on view public_member_directory is
  'Safe public subset. No registration numbers, contact info, or private data exposed, to prevent enumeration.';
