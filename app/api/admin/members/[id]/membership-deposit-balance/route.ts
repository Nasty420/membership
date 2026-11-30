import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const amount = Number(body?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || !["credit", "debit"].includes(body?.direction) || typeof body?.description !== "string" || !body.description.trim()) {
    return NextResponse.json({ error: "Amount, direction, and audit description are required." }, { status: 400 });
  }
  const { error } = await supabaseAdmin().rpc("adjust_membership_deposit_balance", {
    p_member_id: id, p_amount: amount, p_direction: body.direction, p_description: body.description.trim(), p_admin_id: admin.adminId,
  });
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
