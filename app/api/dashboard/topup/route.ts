import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireActiveMember } from "@/lib/memberAccess";

const receiptLimit = 10 * 1024 * 1024;
const receiptTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const db = supabaseAdmin();
  const [methods, requests] = await Promise.all([
    db.from("payment_methods").select("id,name,method_type,instructions,payment_details,crypto_address,crypto_network,crypto_logo_url,payment_qr_code_url").eq("is_active", true).in("method_type", ["crypto", "bank_transfer"]).order("name"),
    db.from("topup_requests").select("id,amount,method,status,requested_at,reference_note,payment_methods(name)").eq("member_id", member.memberId).order("requested_at", { ascending: false }).limit(30),
  ]);
  const error = methods.error ?? requests.error;
  if (error) return NextResponse.json({ error: "Could not load top-up options." }, { status: 500 });
  return NextResponse.json({ methods: methods.data ?? [], requests: requests.data ?? [] });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const form = await req.formData();
  const amount = Number(form.get("amount"));
  const paymentMethodId = String(form.get("paymentMethodId") ?? "");
  const reference = String(form.get("reference") ?? "").trim();
  const file = form.get("receipt");
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter a valid top-up amount." }, { status: 400 });
  if (!paymentMethodId || !reference) return NextResponse.json({ error: "Choose a payment method and enter its reference." }, { status: 400 });
  if (!(file instanceof File) || !file.size || file.size > receiptLimit || !receiptTypes.has(file.type)) return NextResponse.json({ error: "Attach a JPG, PNG, WebP, or PDF receipt smaller than 10 MB." }, { status: 400 });

  const db = supabaseAdmin();
  const { data: method } = await db.from("payment_methods").select("id,name").eq("id", paymentMethodId).eq("is_active", true).in("method_type", ["crypto", "bank_transfer"]).maybeSingle();
  if (!method) return NextResponse.json({ error: "Choose an active bank or crypto payment method." }, { status: 400 });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${member.memberId}/topups/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await db.storage.from("member-documents").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: "Could not upload payment proof." }, { status: 500 });
  const { data: request, error } = await db.from("topup_requests").insert({
    member_id: member.memberId,
    amount,
    method: method.name,
    payment_method_id: method.id,
    reference_note: reference,
    receipt_storage_path: path,
    status: "pending",
  }).select("id,amount,status,requested_at").single();
  if (error) {
    await db.storage.from("member-documents").remove([path]);
    return NextResponse.json({ error: "Could not submit your top-up request." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, request });
}
