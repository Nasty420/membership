-- Support details are organization-wide configuration, edited from
-- Organization Management and safe to show to members/public visitors.
alter table organization_settings
  add column if not exists support_email text,
  add column if not exists support_phone text,
  add column if not exists support_message text;

alter table organization_settings
  drop constraint if exists organization_settings_support_email_length,
  add constraint organization_settings_support_email_length
    check (support_email is null or length(trim(support_email)) between 3 and 254),
  drop constraint if exists organization_settings_support_phone_length,
  add constraint organization_settings_support_phone_length
    check (support_phone is null or length(trim(support_phone)) between 3 and 40),
  drop constraint if exists organization_settings_support_message_length,
  add constraint organization_settings_support_message_length
    check (support_message is null or length(trim(support_message)) <= 500);

comment on column organization_settings.support_email is 'Member support email address.';
comment on column organization_settings.support_phone is 'Member support phone or WhatsApp number.';
