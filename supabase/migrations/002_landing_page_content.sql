-- Public landing-page content is managed by authorized administrators.
-- Images remain externally hosted or can be served from a separately
-- configured Supabase Storage bucket; this table stores only their URLs.

create table if not exists landing_page_content (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('member_photo', 'flyer', 'feature_card')),
  title text not null,
  body text,
  image_url text,
  action_label text,
  action_href text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (content_type in ('member_photo', 'flyer') and image_url is not null and length(trim(image_url)) > 0)
    or content_type = 'feature_card'
  )
);

create index if not exists idx_landing_page_content_active_sort
  on landing_page_content (content_type, is_active, sort_order, created_at desc);

drop trigger if exists trg_landing_page_content_updated_at on landing_page_content;
create trigger trg_landing_page_content_updated_at
  before update on landing_page_content
  for each row execute function set_updated_at();

alter table landing_page_content enable row level security;
create policy admin_all_landing_page_content on landing_page_content
  for all using (is_admin()) with check (is_admin());
