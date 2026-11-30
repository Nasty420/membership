-- Extends the existing asset, benefit, balance, transaction, and document
-- workflows with catalog, manual-payment, investment, and visa capabilities.

create table if not exists payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  method_type text not null default 'other' check (method_type in ('bank_transfer','mobile_money','crypto','other')),
  instructions text,
  payment_details text,
  is_active boolean not null default true,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name)
);

create table if not exists catalog_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  image_url text,
  price numeric(14,2) not null check (price >= 0),
  applicable_membership_level_id uuid references membership_levels(id),
  available_quantity int check (available_quantity is null or available_quantity >= 0),
  is_active boolean not null default true,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_catalog_products_visible on catalog_products(is_active, applicable_membership_level_id);

alter table member_assets add column if not exists catalog_product_id uuid references catalog_products(id);
alter table member_assets add column if not exists acquisition_source text not null default 'assigned' check (acquisition_source in ('purchased','assigned','physically_received'));
alter table member_assets add column if not exists received_at timestamptz;

create table if not exists product_orders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  product_id uuid not null references catalog_products(id),
  quantity int not null default 1 check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  status text not null default 'pending_payment' check (status in ('pending_payment','payment_submitted','paid','fulfilled','rejected','cancelled','refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_product_orders_member on product_orders(member_id, created_at desc);
create index if not exists idx_product_orders_status on product_orders(status, created_at);

create table if not exists product_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references product_orders(id) on delete cascade,
  payment_method_id uuid not null references payment_methods(id),
  amount numeric(14,2) not null check (amount > 0),
  reference text,
  receipt_storage_path text,
  status text not null default 'pending' check (status in ('pending','verified','rejected','refunded')),
  admin_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references admin_users(id)
);
create index if not exists idx_product_payments_status on product_payments(status, submitted_at);

create table if not exists investment_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists investment_opportunities (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references investment_categories(id),
  name text not null,
  description text,
  cover_image_url text,
  minimum_investment numeric(14,2) not null check (minimum_investment > 0),
  target_amount numeric(14,2) check (target_amount is null or target_amount > 0),
  duration_months int check (duration_months is null or duration_months > 0),
  projected_return_text text,
  projected_return_rate numeric(7,4),
  risk_level text not null default 'medium' check (risk_level in ('low','medium','high')),
  project_status text not null default 'open' check (project_status in ('draft','open','funded','closed','cancelled')),
  location text,
  starts_on date,
  matures_on date,
  is_active boolean not null default true,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (matures_on is null or starts_on is null or matures_on >= starts_on)
);
create index if not exists idx_investment_opportunities_visible on investment_opportunities(is_active, project_status, category_id);

create table if not exists member_investments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  opportunity_id uuid not null references investment_opportunities(id),
  amount numeric(14,2) not null check (amount > 0),
  projected_value numeric(14,2),
  status text not null default 'active' check (status in ('pending','active','matured','cancelled')),
  invested_at timestamptz not null default now(),
  maturity_date date,
  created_by uuid references admin_users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_member_investments_member on member_investments(member_id, invested_at desc);

create table if not exists visa_destinations (
  id uuid primary key default gen_random_uuid(),
  country_code text not null unique check (country_code ~ '^[A-Z]{2}$'),
  country_name text not null,
  support_information text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists visa_applications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  destination_id uuid not null references visa_destinations(id),
  purpose_of_travel text not null,
  intended_travel_date date,
  expected_duration_days int check (expected_duration_days is null or expected_duration_days > 0),
  passport_information text,
  supporting_information text,
  status text not null default 'draft' check (status in ('draft','submitted','under_review','additional_information_required','processing','approved','rejected','completed','archived')),
  admin_notes text,
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_visa_applications_member on visa_applications(member_id, created_at desc);
create index if not exists idx_visa_applications_status on visa_applications(status, created_at);

create table if not exists visa_application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references visa_applications(id) on delete cascade,
  title text not null,
  storage_path text not null,
  uploaded_at timestamptz not null default now()
);

alter table member_transactions drop constraint if exists member_transactions_type_check;
alter table member_transactions add constraint member_transactions_type_check check (type in ('credit','debit','withdrawal','topup','donation','adjustment','purchase','investment'));

create or replace function create_member_investment(p_member_id uuid, p_opportunity_id uuid, p_amount numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_minimum numeric; v_status text; v_matures_on date; v_rate numeric; v_available numeric; v_id uuid;
begin
  if p_amount <= 0 then raise exception 'Investment amount must be positive'; end if;
  select minimum_investment, project_status, matures_on, projected_return_rate into v_minimum, v_status, v_matures_on, v_rate from investment_opportunities where id = p_opportunity_id and is_active = true for update;
  if not found or v_status <> 'open' then raise exception 'Investment opportunity is not available'; end if;
  if p_amount < v_minimum then raise exception 'Investment amount is below the minimum'; end if;
  select current_balance - pending_withdrawals into v_available from member_balances where member_id = p_member_id for update;
  if not found or v_available < p_amount then raise exception 'Insufficient available balance'; end if;
  update member_balances set current_balance = current_balance - p_amount, total_debits = total_debits + p_amount, updated_at = now() where member_id = p_member_id;
  insert into member_investments(member_id, opportunity_id, amount, projected_value, maturity_date, status) values (p_member_id, p_opportunity_id, p_amount, case when v_rate is null then null else p_amount * (1 + v_rate) end, v_matures_on, 'active') returning id into v_id;
  insert into member_transactions(member_id, type, amount, description, reference_id) values (p_member_id, 'investment', p_amount, 'Investment contribution', v_id);
  return v_id;
end; $$;

create or replace function resolve_product_payment(p_payment_id uuid, p_resolution text, p_admin_id uuid, p_admin_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_order product_orders%rowtype; v_payment product_payments%rowtype; v_product catalog_products%rowtype;
begin
  select * into v_payment from product_payments where id = p_payment_id for update;
  if not found or v_payment.status <> 'pending' then raise exception 'Payment is not pending'; end if;
  if p_resolution not in ('verified','rejected','refunded') then raise exception 'Invalid payment resolution'; end if;
  select * into v_order from product_orders where id = v_payment.order_id for update;
  update product_payments set status = p_resolution, admin_notes = p_admin_notes, reviewed_at = now(), reviewed_by = p_admin_id where id = p_payment_id;
  if p_resolution = 'verified' then
    select * into v_product from catalog_products where id = v_order.product_id for update;
    if not found or not v_product.is_active then raise exception 'Product is not available'; end if;
    if v_product.available_quantity is not null and v_product.available_quantity < v_order.quantity then raise exception 'Insufficient product availability'; end if;
    if v_product.available_quantity is not null then update catalog_products set available_quantity = available_quantity - v_order.quantity, updated_at = now() where id = v_product.id; end if;
    update product_orders set status = 'paid', updated_at = now() where id = v_order.id;
    insert into member_assets(member_id, name, description, image_url, catalog_product_id, acquisition_source, created_by) values(v_order.member_id, v_product.name, v_product.description, v_product.image_url, v_product.id, 'purchased', p_admin_id);
    insert into member_transactions(member_id, type, amount, description, reference_id, created_by) values(v_order.member_id, 'purchase', v_payment.amount, 'Product payment verified: ' || v_product.name, v_order.id, p_admin_id);
  else
    update product_orders set status = case when p_resolution = 'refunded' then 'refunded' else 'rejected' end, updated_at = now() where id = v_order.id;
  end if;
end; $$;

do $$ declare t text; begin
  foreach t in array array['payment_methods','catalog_products','product_orders','product_payments','investment_categories','investment_opportunities','member_investments','visa_destinations','visa_applications','visa_application_documents'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all using (is_admin()) with check (is_admin())', 'admin_all_' || t, t);
  end loop;
end $$;

drop trigger if exists trg_payment_methods_updated_at on payment_methods;
create trigger trg_payment_methods_updated_at before update on payment_methods for each row execute function set_updated_at();
drop trigger if exists trg_catalog_products_updated_at on catalog_products;
create trigger trg_catalog_products_updated_at before update on catalog_products for each row execute function set_updated_at();
drop trigger if exists trg_product_orders_updated_at on product_orders;
create trigger trg_product_orders_updated_at before update on product_orders for each row execute function set_updated_at();
drop trigger if exists trg_investment_opportunities_updated_at on investment_opportunities;
create trigger trg_investment_opportunities_updated_at before update on investment_opportunities for each row execute function set_updated_at();
drop trigger if exists trg_visa_applications_updated_at on visa_applications;
create trigger trg_visa_applications_updated_at before update on visa_applications for each row execute function set_updated_at();
