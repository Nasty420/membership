-- Organization identity and administrator-managed public landing media.
create table if not exists organization_settings (
  id boolean primary key default true check (id),
  name text not null default 'Membership Portal' check (length(trim(name)) between 2 and 120),
  logo_url text,
  updated_by uuid references admin_users(id),
  updated_at timestamptz not null default now()
);

insert into organization_settings (id, name)
values (true, 'Membership Portal')
on conflict (id) do nothing;

drop trigger if exists trg_organization_settings_updated_at on organization_settings;
create trigger trg_organization_settings_updated_at
  before update on organization_settings
  for each row execute function set_updated_at();

alter table organization_settings enable row level security;
create policy admin_all_organization_settings on organization_settings
  for all using (is_admin()) with check (is_admin());

-- The application uploads through an authenticated server route using the
-- service role. Public read access is intentional: these assets are rendered
-- on the public landing page.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'organization-media',
  'organization-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Starter visuals are clearly labelled demo content and may be hidden or
-- replaced at any time from Organization Management.
insert into landing_page_content (content_type, title, body, image_url, sort_order, is_active)
select demo.content_type, demo.title, demo.body, demo.image_url, demo.sort_order, true
from (
  values
    ('member_photo'::text, 'A community that grows together', 'Demo photo — replace this from Organization Management whenever you are ready.', 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1400&q=85', 10),
    ('member_photo'::text, 'Every member has a place here', 'Demo photo — upload your own organization moment from Organization Management.', 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1400&q=85', 20),
    ('flyer'::text, 'Welcome to our community', 'This is a demo flyer. Administrators can replace it with an event or announcement image.', 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1200&q=85', 10)
) as demo(content_type, title, body, image_url, sort_order)
where not exists (select 1 from landing_page_content);
