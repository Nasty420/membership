import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

const receiptLimit = 10 * 1024 * 1024;

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const { data: profile } = await supabase.from("members").select("membership_level_id").eq("id", member.memberId).single();
  const [products, orders, methods, checkouts] = await Promise.all([
    supabase.from("catalog_products").select("*").eq("is_active", true).or(`applicable_membership_level_id.is.null,applicable_membership_level_id.eq.${profile?.membership_level_id ?? "00000000-0000-0000-0000-000000000000"}`).order("name"),
    supabase.from("product_orders").select("*, catalog_products(name, description, image_url), product_payments(id, status, reference, submitted_at)").eq("member_id", member.memberId).order("created_at", { ascending: false }),
    supabase.from("payment_methods").select("id, name, method_type, instructions, payment_details, crypto_address, crypto_network, crypto_logo_url, payment_qr_code_url").eq("is_active", true).order("name"),
    supabase.from("product_cart_checkouts").select("id, total_amount, status, reference, submitted_at, payment_methods(name), product_orders(quantity, unit_price, catalog_products(name))").eq("member_id", member.memberId).order("submitted_at", { ascending: false }),
  ]);
  const error = [products.error, orders.error, methods.error, checkouts.error].find(Boolean);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: products.data ?? [], orders: orders.data ?? [], methods: methods.data ?? [], checkouts: checkouts.data ?? [] });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const orderId = String(form.get("orderId") ?? ""); const paymentMethodId = String(form.get("paymentMethodId") ?? ""); const reference = String(form.get("reference") ?? "").trim(); const file = form.get("receipt");
    const cartItemsRaw = form.get("cartItems");
    if ((!orderId && !cartItemsRaw) || !paymentMethodId || !reference) return NextResponse.json({ error: "Cart, payment method, and reference are required." }, { status: 400 });
    if (!(file instanceof File) || file.size === 0 || file.size > receiptLimit) return NextResponse.json({ error: "Attach a receipt smaller than 10 MB." }, { status: 400 });
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_"); const path = `${member.memberId}/commerce/${crypto.randomUUID()}-${safeName}`;
    if (cartItemsRaw) {
      let cartItems: unknown;
      try { cartItems = JSON.parse(String(cartItemsRaw)); } catch { return NextResponse.json({ error: "Your cart is invalid." }, { status: 400 }); }
      if (!Array.isArray(cartItems) || cartItems.length === 0 || cartItems.some((item) => !item || typeof item.productId !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1)) return NextResponse.json({ error: "Your cart is invalid." }, { status: 400 });
      const { error: uploadError } = await supabase.storage.from("member-documents").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
      if (uploadError) return NextResponse.json({ error: "Could not upload receipt." }, { status: 500 });
      const { data: checkoutId, error } = await supabase.rpc("create_member_product_cart_checkout", { p_member_id: member.memberId, p_items: cartItems.map((item) => ({ product_id: item.productId, quantity: item.quantity })), p_payment_method_id: paymentMethodId, p_reference: reference, p_receipt_storage_path: path });
      if (error) { await supabase.storage.from("member-documents").remove([path]); return NextResponse.json({ error: error.message }, { status: 400 }); }
      return NextResponse.json({ ok: true, checkoutId });
    }
    const { data: order } = await supabase.from("product_orders").select("id, unit_price, quantity, status").eq("id", orderId).eq("member_id", member.memberId).maybeSingle();
    const { data: method } = await supabase.from("payment_methods").select("id").eq("id", paymentMethodId).eq("is_active", true).maybeSingle();
    if (!order || order.status !== "pending_payment" || !method) return NextResponse.json({ error: "This order cannot accept a payment submission." }, { status: 400 });
    const { error: uploadError } = await supabase.storage.from("member-documents").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
    if (uploadError) return NextResponse.json({ error: "Could not upload receipt." }, { status: 500 });
    const { error } = await supabase.from("product_payments").insert({ order_id: order.id, payment_method_id: method.id, amount: Number(order.unit_price) * order.quantity, reference, receipt_storage_path: path });
    if (error) { await supabase.storage.from("member-documents").remove([path]); return NextResponse.json({ error: error.message }, { status: 500 }); }
    await supabase.from("product_orders").update({ status: "payment_submitted" }).eq("id", order.id);
    return NextResponse.json({ ok: true });
  }
  const body = await req.json().catch(() => null);
  if (body?.action !== "createOrder" || typeof body.productId !== "string") return NextResponse.json({ error: "Invalid order." }, { status: 400 });
  const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
  const { data: profile } = await supabase.from("members").select("membership_level_id").eq("id", member.memberId).single();
  const { data: product } = await supabase.from("catalog_products").select("id, price, applicable_membership_level_id, available_quantity, is_active").eq("id", body.productId).maybeSingle();
  if (!product?.is_active || (product.applicable_membership_level_id && product.applicable_membership_level_id !== profile?.membership_level_id)) return NextResponse.json({ error: "This item is not available for your membership level." }, { status: 400 });
  if (product.available_quantity !== null && product.available_quantity < quantity) return NextResponse.json({ error: "Requested quantity is not available." }, { status: 400 });
  const { data: order, error } = await supabase.from("product_orders").insert({ member_id: member.memberId, product_id: product.id, quantity, unit_price: product.price }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, order });
}
