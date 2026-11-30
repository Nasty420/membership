-- Administrator-managed leadership profiles for the public Grand Masters carousel.
create table if not exists grand_masters (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  position text not null check (length(trim(position)) between 2 and 120),
  active_from date,
  inactive_on date,
  description text,
  image_url text not null check (length(trim(image_url)) > 0),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (inactive_on is null or active_from is null or inactive_on >= active_from)
);

create index if not exists idx_grand_masters_display
  on grand_masters (is_active, sort_order, created_at desc);

drop trigger if exists trg_grand_masters_updated_at on grand_masters;
create trigger trg_grand_masters_updated_at
  before update on grand_masters
  for each row execute function set_updated_at();

alter table grand_masters enable row level security;
create policy admin_all_grand_masters on grand_masters
  for all using (is_admin()) with check (is_admin());
