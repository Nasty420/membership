-- Member credentials are deliberately separate from profile data.  The
-- application stores only salted, derived values; neither a password nor a
-- PIN is ever stored in plain text.
create table if not exists member_access_credentials (
  member_id uuid primary key references members(id) on delete cascade,
  password_hash text,
  password_salt text,
  pin_hash text,
  pin_salt text,
  password_updated_at timestamptz,
  pin_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (password_hash is null and password_salt is null)
    or (password_hash is not null and password_salt is not null)
  ),
  check (
    (pin_hash is null and pin_salt is null)
    or (pin_hash is not null and pin_salt is not null)
  )
);

alter table member_access_credentials enable row level security;

drop trigger if exists trg_member_access_credentials_updated_at on member_access_credentials;
create trigger trg_member_access_credentials_updated_at
  before update on member_access_credentials
  for each row execute function set_updated_at();

comment on table member_access_credentials is
  'Server-only salted member password and PIN verifiers. Never expose these columns to clients or administrators.';
