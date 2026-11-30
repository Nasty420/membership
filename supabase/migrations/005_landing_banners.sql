-- Adds large, administrator-managed banners displayed above the homepage hero.
alter table landing_page_content
  drop constraint if exists landing_page_content_content_type_check,
  drop constraint if exists landing_page_content_check;

alter table landing_page_content
  add constraint landing_page_content_content_type_check
    check (content_type in ('banner', 'member_photo', 'flyer', 'feature_card')),
  add constraint landing_page_content_image_requirement_check
    check (
      (content_type in ('banner', 'member_photo', 'flyer') and image_url is not null and length(trim(image_url)) > 0)
      or content_type = 'feature_card'
    );
