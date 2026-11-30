-- Presentation details for administrator-reviewed investment opportunities
-- and manual cryptocurrency payment methods.
alter table investment_opportunities add column if not exists company_name text;
alter table investment_opportunities add column if not exists company_logo_url text;

alter table payment_methods add column if not exists crypto_address text;
alter table payment_methods add column if not exists crypto_network text;
alter table payment_methods add column if not exists crypto_logo_url text;
alter table payment_methods add column if not exists payment_qr_code_url text;

-- Familiar-company templates stay inactive drafts. They are not investment
-- recommendations or live offers, and need lawful administrator review.
insert into investment_opportunities (
  name, company_name, description, minimum_investment, duration_months,
  projected_return_text, risk_level, project_status, is_active
)
select v.name, v.company_name,
  'Draft template only. Confirm authorized investment access, current disclosures, jurisdictional eligibility, pricing, and risks before activation.',
  500000, null, 'No projection is published. Returns are not guaranteed.', 'high', 'draft', false
from (values
  ('Draft: Apple Inc. investment access', 'Apple Inc.'),
  ('Draft: Microsoft Corporation investment access', 'Microsoft Corporation'),
  ('Draft: NVIDIA Corporation investment access', 'NVIDIA Corporation'),
  ('Draft: Alphabet Inc. investment access', 'Alphabet Inc.'),
  ('Draft: Amazon.com, Inc. investment access', 'Amazon.com, Inc.')
) as v(name, company_name)
where not exists (select 1 from investment_opportunities o where o.name = v.name);
