import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const [{ data: profile }, { data: products, error: productsError }, { data: balance }, { data: requests, error: requestsError }, { data: pendingRequests, error: pendingError }] = await Promise.all([
    supabase.from("members").select("membership_level_id").eq("id", member.memberId).single(),
    supabase.from("catalog_products").select("id, name, description, image_url, price, available_quantity, applicable_membership_level_id").eq("is_active", true).order("name"),
    supabase.from("membership_deposit_balances").select("current_balance").eq("member_id", member.memberId).maybeSingle(),
    supabase.from("membership_item_purchase_requests").select("id, items, total_amount, status, admin_notes, requested_at, reviewed_at").eq("member_id", member.memberId).order("requested_at", { ascending: false }).limit(20),
    supabase.from("membership_item_purchase_requests").select("total_amount").eq("member_id", member.memberId).eq("status", "pending"),
  ]);
  if (productsError || requestsError || pendingError) return NextResponse.json({ error: "Could not load deposit purchases." }, { status: 500 });
  const eligibleProducts = (products ?? []).filter((product) => !product.applicable_membership_level_id || product.applicable_membership_level_id === profile?.membership_level_id);
  const pendingAmount = (pendingRequests ?? []).reduce((sum, request) => sum + Number(request.total_amount), 0);
  return NextResponse.json({ products: eligibleProducts, balance: Math.max(0, Number(balance?.current_balance ?? 0) - pendingAmount), requests: requests ?? [] });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 50) {
    return NextResponse.json({ error: "Choose at least one item." }, { status: 400 });
  }
  const items = body.items.map((item: any) => ({ product_id: item?.productId, quantity: item?.quantity }));
  if (items.some((item: any) => typeof item.product_id !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100)) {
    return NextResponse.json({ error: "The selected items or quantities are invalid." }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin().rpc("create_member_membership_item_purchase_request", {
    p_member_id: member.memberId,
    p_items: items,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, requestId: data });
}
