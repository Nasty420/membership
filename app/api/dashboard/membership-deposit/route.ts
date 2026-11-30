import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

const receiptLimit = 10 * 1024 * 1024;
const receiptTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const db = supabaseAdmin();
  const [balance, methods, requests] = await Promise.all([
    db.from("membership_deposit_balances").select("current_balance,total_credits,total_debits").eq("member_id", member.memberId).maybeSingle(),
    db.from("payment_methods").select("id,name,method_type,instructions,payment_details,crypto_address,crypto_network,crypto_logo_url,payment_qr_code_url").eq("is_active", true).in("method_type", ["crypto", "bank_transfer"]).order("name"),
    db.from("membership_deposit_requests").select("id,amount,reference,status,requested_at,request_type,payment_methods(name)").eq("member_id", member.memberId).order("requested_at", { ascending: false }).limit(30),
  ]);
  const error = balance.error ?? methods.error ?? requests.error;
  if (error) return NextResponse.json({ error: "Could not load membership deposit information." }, { status: 500 });
  const [{ data: policy }, { data: extensions }, { data: verifiedInitialDeposit }] = await Promise.all([
    db.from("membership_extension_policy").select("required_amount,initial_deposit_target,extension_days,timezone").eq("id", true).maybeSingle(),
    db.from("membership_extensions").select("id,original_deadline,extended_deadline,status,extension_days,granted_at,qualifying_request_id").eq("member_id", member.memberId).order("granted_at", { ascending: false }).limit(20),
    db.rpc("get_verified_initial_deposit_total", { p_member_id: member.memberId }),
  ]);
  return NextResponse.json({ balance: balance.data ?? { current_balance: 0, total_credits: 0, total_debits: 0 }, verifiedInitialDeposit, initialDepositTarget: Number(policy?.initial_deposit_target ?? 300), extensionRequiredAmount: Number(policy?.required_amount ?? 300), extensionDays: policy?.extension_days ?? 7, timezone: policy?.timezone ?? "UTC", extensions: extensions ?? [], methods: methods.data ?? [], requests: requests.data ?? [] });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const form = await req.formData();
  const amount = Number(form.get("amount"));
  const paymentMethodId = String(form.get("paymentMethodId") ?? "");
  const reference = String(form.get("reference") ?? "").trim();
  const requestType = String(form.get("requestType") ?? "initial");
  const file = form.get("receipt");
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter a valid deposit amount." }, { status: 400 });
  if (!paymentMethodId || !reference) return NextResponse.json({ error: "Choose a payment method and enter its reference." }, { status: 400 });
  if (!["initial", "extension"].includes(requestType)) return NextResponse.json({ error: "Choose a valid deposit purpose." }, { status: 400 });
  if (!(file instanceof File) || !file.size || file.size > receiptLimit || !receiptTypes.has(file.type)) return NextResponse.json({ error: "Attach a JPG, PNG, WebP, or PDF receipt smaller than 10 MB." }, { status: 400 });
  const db = supabaseAdmin();
  if (requestType === "extension") {
    const { data: policy, error: policyError } = await db.from("membership_extension_policy").select("required_amount").eq("id", true).single();
    if (policyError) return NextResponse.json({ error: "Could not load the extension payment policy." }, { status: 500 });
    if (amount < Number(policy.required_amount)) return NextResponse.json({ error: `A qualifying extension payment must be at least $${Number(policy.required_amount).toFixed(2)}.` }, { status: 400 });
  }
  const { data: method } = await db.from("payment_methods").select("id").eq("id", paymentMethodId).eq("is_active", true).in("method_type", ["crypto", "bank_transfer"]).maybeSingle();
  if (!method) return NextResponse.json({ error: "Choose an active bank or crypto payment method." }, { status: 400 });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${member.memberId}/membership-deposits/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await db.storage.from("member-documents").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: "Could not upload payment proof." }, { status: 500 });
  const { data: request, error } = await db.from("membership_deposit_requests").insert({ member_id: member.memberId, amount, payment_method_id: method.id, reference, receipt_storage_path: path, request_type: requestType }).select("id,amount,status,requested_at,request_type").single();
  if (error) {
    await db.storage.from("member-documents").remove([path]);
    return NextResponse.json({ error: "Could not submit your membership deposit." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, request });
}
