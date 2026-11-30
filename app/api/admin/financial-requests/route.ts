import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = supabaseAdmin();
  const [withdrawals, topups, donations, membershipDeposits] = await Promise.all([
    supabase.from("withdrawal_requests").select("id, member_id, amount, method, destination_details, payout_account_id, status, requested_at, payout_account:member_payout_accounts(account_holder_name, account_reference, banks(name, country_code, payout_instructions)), members(registration_number, first_name, last_name)").eq("status", "pending").order("requested_at"),
    supabase.from("topup_requests").select("id, member_id, amount, method, reference_note, receipt_storage_path, status, requested_at, payment_methods(name), members(registration_number, first_name, last_name)").eq("status", "pending").order("requested_at"),
    supabase.from("donations").select("id, member_id, amount, status, requested_at, members(registration_number, first_name, last_name)").eq("status", "pending").order("requested_at"),
    supabase.from("membership_deposit_requests").select("id, member_id, amount, reference, receipt_storage_path, request_type, status, requested_at, payment_methods(name), members(registration_number, first_name, last_name, membership_deadline)").eq("status", "pending").order("requested_at"),
  ]);
  const error = [withdrawals.error, topups.error, donations.error, membershipDeposits.error].find(Boolean);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const signReceipts = async (rows: any[]) => Promise.all((rows ?? []).map(async (row) => {
    if (!row.receipt_storage_path) return row;
    const { data } = await supabase.storage.from("member-documents").createSignedUrl(row.receipt_storage_path, 60 * 10);
    return { ...row, receipt_url: data?.signedUrl ?? null, receipt_is_pdf: row.receipt_storage_path.toLowerCase().endsWith(".pdf") };
  }));
  const [signedTopups, signedMembershipDeposits] = await Promise.all([signReceipts(topups.data ?? []), signReceipts(membershipDeposits.data ?? [])]);
  return NextResponse.json({ withdrawals: withdrawals.data ?? [], topups: signedTopups, donations: donations.data ?? [], membershipDeposits: signedMembershipDeposits });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || !["withdrawal", "topup", "donation", "membership_deposit"].includes(body.type) || typeof body.id !== "string" || typeof body.resolution !== "string") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (body.type === "membership_deposit") {
    if (!["completed", "rejected"].includes(body.resolution)) return NextResponse.json({ error: "Invalid membership deposit resolution." }, { status: 400 });
    const { error } = await supabaseAdmin().rpc("resolve_membership_deposit_request", { p_request_id: body.id, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: typeof body.notes === "string" ? body.notes : null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  const { error } = await supabaseAdmin().rpc("resolve_member_financial_request", { p_request_type: body.type, p_request_id: body.id, p_resolution: body.resolution, p_admin_id: admin.adminId, p_admin_notes: typeof body.notes === "string" ? body.notes : null });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
