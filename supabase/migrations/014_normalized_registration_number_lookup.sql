-- Keep the admin-entered registration number intact while maintaining one
-- canonical key for every lookup and duplicate check. This supports numeric,
-- mixed-case, leading-zero, and long text identifiers without numeric casts.
alter table members
  add column if not exists registration_number_normalized text
  generated always as (upper(btrim(registration_number))) stored;

create unique index if not exists members_registration_number_normalized_key
  on members (registration_number_normalized);

comment on column members.registration_number_normalized is
  'Generated uppercase/trimmed registration-number lookup key. Do not use it as the display value.';
