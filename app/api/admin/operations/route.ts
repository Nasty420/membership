import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";
import { parseMoneyAmount } from "@/lib/money";

const editableTables = new Set(["payment_methods", "catalog_products", "investment_categories", "investment_opportunities", "visa_destinations"]);

export async function GET() {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = supabaseAdmin();
  const [levels, products, payments, categories, opportunities, orders, submittedPayments, cartCheckouts, depositPurchases, destinations, applications, investments] = await Promise.all([
    supabase.from("membership_levels").select("id, name").order("sort_order").order("name"),
    supabase.from("catalog_products").select("*, membership_levels(name)").order("created_at", { ascending: false }),
    supabase.from("payment_methods").select("*").order("name"),
    supabase.from("investment_categories").select("*").order("sort_order").order("name"),
    supabase.from("investment_opportunities").select("*, investment_categories(name), investment_documents(id, title, storage_path)").order("created_at", { ascending: false }),
    supabase.from("product_orders").select("*, members(registration_number, first_name, last_name), catalog_products(name)").order("created_at", { ascending: false }).limit(100),
    supabase.from("product_payments").select("*, product_orders(id, members(registration_number, first_name, last_name), catalog_products(name)), payment_methods(name)").eq("status", "pending").order("submitted_at"),
    supabase.from("product_cart_checkouts").select("*, members(registration_number, first_name, last_name), payment_methods(name), product_orders(quantity, catalog_products(name))").eq("status", "payment_submitted").order("submitted_at"),
    supabase.from("membership_item_purchase_requests").select("id, member_id, items, total_amount, requested_at, members(registration_number, first_name, last_name)").eq("status", "pending").order("requested_at"),
    supabase.from("visa_destinations").select("*").order("sort_order").order("country_name"),
    supabase.from("visa_applications").select("*, members(registration_number, first_name, last_name), visa_destinations(country_name, country_code), visa_application_documents(id, title, storage_path)").order("created_at", { ascending: false }).limit(100),
    supabase.from("member_investments").select("*, members(registration_number, first_name, last_name), investment_opportunities(name), investment_status_history(id, old_status, new_status, note, created_at)").order("invested_at", { ascending: false }).limit(200),
  ]);
  const error = [levels, products, payments, categories, opportunities, orders, submittedPayments, cartCheckouts, depositPurchases, destinations, applications, investments].map((result) => result.error).find(Boolean);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const cartPaymentsForReview = (cartCheckouts.data ?? []).map((checkout) => ({
    id: checkout.id,
    amount: checkout.total_amount,
    reference: checkout.reference,
    payment_methods: checkout.payment_methods,
    product_orders: {
      members: checkout.members,
      catalog_products: { name: `Cart: ${(checkout.product_orders ?? []).map((order: any) => `${order.catalog_products?.name ?? "Item"} × ${order.quantity}`).join(", ")}` },
    },
  }));
  return NextResponse.json({ levels: levels.data ?? [], products: products.data ?? [], paymentMethods: payments.data ?? [], categories: categories.data ?? [], opportunities: opportunities.data ?? [], orders: orders.data ?? [], submittedPayments: [...(submittedPayments.data ?? []), ...cartPaymentsForReview], membershipItemPurchases: depositPurchases.data ?? [], destinations: destinations.data ?? [], visaApplications: applications.data ?? [], investments: investments.data ?? [] });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const body = await req.json().catch(() => null); const supabase = supabaseAdmin();
  if (!body?.action) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (body.action === "resolveMembershipItemPurchase") {
    if (typeof body.requestId !== "string" || !["approved", "rejected"].includes(body.resolution)) return NextResponse.json({ error: "Invalid membership item purchase review." }, { status: 400 });
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    if (body.resolution === "rejected" && !notes) return NextResponse.json({ error: "Enter a reason before rejecting this purchase." }, { status: 400 });
    const { error } = await supabase.rpc("resolve_membership_item_purchase_request", { p_request_id: body.requestId, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: notes || null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "create") {
    const table = body.table; if (!editableTables.has(table) || !body.values || typeof body.values !== "object") return NextResponse.json({ error: "Invalid record." }, { status: 400 });
    const values: Record<string, unknown> = { ...body.values };
    if (["payment_methods", "catalog_products", "investment_opportunities"].includes(table)) values.created_by = admin.adminId;
    if (table === "payment_methods") {
      const paymentError = normalizePaymentMethod(values);
      if (paymentError) return NextResponse.json({ error: paymentError }, { status: 400 });
    }
    if (table === "catalog_products") { if (!String(values.name ?? "").trim() || !Number.isFinite(Number(values.price)) || Number(values.price) < 0) return NextResponse.json({ error: "Product name and a valid price are required." }, { status: 400 }); if (values.image_url && !String(values.image_url).includes("/storage/v1/object/public/organization-media/")) return NextResponse.json({ error: "Use the product image picker." }, { status: 400 }); }
    if (table === "investment_opportunities") {
      const amountError = normalizeInvestmentAmounts(values);
      if (!String(values.name ?? "").trim() || amountError) return NextResponse.json({ error: amountError ?? "Provide an investment name." }, { status: 400 });
      if ([values.cover_image_url, values.company_logo_url].filter(Boolean).some((url) => !String(url).includes("/storage/v1/object/public/organization-media/"))) return NextResponse.json({ error: "Use the image picker for investment images." }, { status: 400 });
    }
    if (table === "visa_destinations") { values.country_code = String(values.country_code ?? "").trim().toUpperCase(); if (!/^[A-Z]{2}$/.test(String(values.country_code)) || !String(values.country_name ?? "").trim()) return NextResponse.json({ error: "Country code and name are required." }, { status: 400 }); }
    const { error } = await supabase.from(table).insert(values); if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "update" || body.action === "delete") {
    const table = body.table; if (!editableTables.has(table) || typeof body.id !== "string") return NextResponse.json({ error: "Invalid record." }, { status: 400 });
    if (body.action === "update" && table === "payment_methods") {
      const values = body.values ?? {};
      if (!values || typeof values !== "object") return NextResponse.json({ error: "Invalid payment-method update." }, { status: 400 });
      const allowedKeys = new Set(["name", "method_type", "instructions", "payment_details", "crypto_address", "crypto_network", "crypto_logo_url", "payment_qr_code_url", "is_active"]);
      for (const key of Object.keys(values)) if (!allowedKeys.has(key)) return NextResponse.json({ error: "Invalid payment-method field." }, { status: 400 });
      const paymentError = normalizePaymentMethod(values as Record<string, unknown>, true);
      if (paymentError) return NextResponse.json({ error: paymentError }, { status: 400 });
    }
    if (body.action === "update" && table === "investment_opportunities") {
      const values = body.values ?? {};
      const amountError = normalizeInvestmentAmounts(values);
      if (!String(values.name ?? "").trim() || amountError || !["draft", "open", "funded", "closed", "cancelled"].includes(values.project_status) || !["low", "medium", "high"].includes(values.risk_level)) return NextResponse.json({ error: amountError ?? "Provide valid investment amounts, risk level, and project status." }, { status: 400 });
      if ([values.cover_image_url, values.company_logo_url].filter(Boolean).some((url) => !String(url).includes("/storage/v1/object/public/organization-media/"))) return NextResponse.json({ error: "Use the image picker for investment images." }, { status: 400 });
    }
    const query = body.action === "delete" ? supabase.from(table).delete().eq("id", body.id) : supabase.from(table).update(body.values ?? {}).eq("id", body.id);
    const { error } = await query; if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "resolveProductPayment") {
    if (typeof body.paymentId !== "string" || !["verified", "rejected", "refunded"].includes(body.resolution)) return NextResponse.json({ error: "Invalid payment review." }, { status: 400 });
    const { data: cartCheckout } = await supabase.from("product_cart_checkouts").select("id").eq("id", body.paymentId).maybeSingle();
    if (cartCheckout) {
      const { error } = await supabase.rpc("resolve_product_cart_checkout", { p_checkout_id: cartCheckout.id, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: typeof body.notes === "string" ? body.notes.trim() || null : null });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    const { error } = await supabase.rpc("resolve_product_payment", { p_payment_id: body.paymentId, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: typeof body.notes === "string" ? body.notes.trim() || null : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "resolveCartCheckout") {
    if (typeof body.checkoutId !== "string" || !["verified", "rejected", "refunded"].includes(body.resolution)) return NextResponse.json({ error: "Invalid cart payment review." }, { status: 400 });
    const { error } = await supabase.rpc("resolve_product_cart_checkout", { p_checkout_id: body.checkoutId, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: typeof body.notes === "string" ? body.notes.trim() || null : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "updateVisaApplication") {
    if (typeof body.applicationId !== "string" || !["submitted","under_review","additional_information_required","processing","approved","rejected","completed","archived"].includes(body.status)) return NextResponse.json({ error: "Invalid visa update." }, { status: 400 });
    const { error } = await supabase.from("visa_applications").update({ status: body.status, admin_notes: typeof body.notes === "string" ? body.notes.trim() || null : null }).eq("id", body.applicationId); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "updateInvestmentStatus") {
    if (typeof body.investmentId !== "string" || !["pending","confirmed","active","approaching_maturity","matured","awaiting_settlement","cancelled","rejected"].includes(body.status)) return NextResponse.json({ error: "Invalid investment status." }, { status: 400 });
    const { error } = await supabase.rpc("update_member_investment_status", { p_investment_id: body.investmentId, p_status: body.status, p_admin_id: admin.adminId, p_note: typeof body.note === "string" ? body.note : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  if (body.action === "settleInvestment") {
    if (typeof body.investmentId !== "string" || !Number.isFinite(Number(body.amount)) || Number(body.amount) < 0) return NextResponse.json({ error: "A valid settlement amount is required." }, { status: 400 });
    const { error } = await supabase.rpc("settle_member_investment", { p_investment_id: body.investmentId, p_settlement_amount: Number(body.amount), p_admin_id: admin.adminId, p_note: typeof body.note === "string" ? body.note : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}

function normalizeInvestmentAmounts(values: Record<string, unknown>): string | null {
  const minimum = parseMoneyAmount(values.minimum_investment);
  const maximum = values.maximum_investment == null || values.maximum_investment === "" ? null : parseMoneyAmount(values.maximum_investment);
  const target = values.target_amount == null || values.target_amount === "" ? null : parseMoneyAmount(values.target_amount);
  if (minimum === null || minimum <= 0) return "Enter a positive minimum investment amount.";
  if (maximum !== null && (maximum <= 0 || maximum < minimum)) return "Maximum investment must be a positive amount no lower than the minimum.";
  if (target !== null && (target <= 0 || target < minimum)) return "Target amount must be a positive amount no lower than the minimum.";
  values.minimum_investment = minimum;
  values.maximum_investment = maximum;
  values.target_amount = target;
  return null;
}

function normalizePaymentMethod(values: Record<string, unknown>, partial = false): string | null {
  if (!partial || values.name !== undefined) {
    const name = String(values.name ?? "").trim();
    if (!name || name.length > 120) return "Payment-method name is required and must be 120 characters or fewer.";
    values.name = name;
  }
  if (!partial || values.method_type !== undefined) {
    if (!["bank_transfer", "mobile_money", "crypto", "other"].includes(String(values.method_type))) return "Choose a valid payment-method type.";
  }
  for (const key of ["instructions", "payment_details", "crypto_address", "crypto_network"] as const) {
    if (values[key] !== undefined) {
      const value = typeof values[key] === "string" ? values[key].trim() : "";
      if (value.length > 4000) return "Payment details must be 4,000 characters or fewer.";
      values[key] = value || null;
    }
  }
  for (const key of ["crypto_logo_url", "payment_qr_code_url"] as const) {
    if (values[key] && !String(values[key]).includes("/storage/v1/object/public/organization-media/")) return "Use the image picker for payment logos and QR codes.";
  }
  if (values.is_active !== undefined && typeof values.is_active !== "boolean") return "Payment availability must be true or false.";
  return null;
}
