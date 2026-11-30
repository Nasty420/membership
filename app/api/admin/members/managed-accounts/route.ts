import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

export async function GET() {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const db = supabaseAdmin();
  const { data, error } = await db.from("members").select("id, registration_number, first_name, last_name, display_name, status, send_as_enabled, managed_by_admin_id, membership_levels(name), positions(name), community_messages(id, created_at)").eq("account_source", "admin_managed").order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ accounts: data ?? [], role: admin.role });
}
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const body = await request.json().catch(() => null); const registrationNumber = String(body?.registrationNumber ?? "").trim(); const fullName = String(body?.fullName ?? "").trim();
  if (!hasRegistrationNumber(registrationNumber) || !fullName) return NextResponse.json({ error: "Full name and registration number are required." }, { status: 400 });
  const db = supabaseAdmin(); const { data: existing } = await db.from("members").select("id").eq("registration_number_normalized", normalizeRegistrationNumber(registrationNumber)).maybeSingle(); if (existing) return NextResponse.json({ error: "Registration number already exists." }, { status: 409 });
  const words = fullName.split(/\s+/); const { data: member, error } = await db.from("members").insert({ registration_number: registrationNumber, first_name: words.shift(), last_name: words.join(" ") || null, display_name: fullName, membership_level_id: body.membershipLevelId || null, position_id: body.positionId || null, status: "active", account_source: "admin_managed", managed_by_admin_id: admin.adminId, send_as_enabled: Boolean(body.sendAsEnabled), created_by: admin.adminId }).select("id").single();
  if (error || !member) return NextResponse.json({ error: error?.message ?? "Unable to create account." }, { status: 500 });
  await Promise.all([db.from("member_balances").insert({ member_id: member.id }), db.from("managed_member_authorizations").upsert({ admin_id: admin.adminId, member_id: member.id, can_send_as: Boolean(body.sendAsEnabled), granted_by: admin.adminId }), db.from("community_audit_log").insert({ action: "managed_account_created", admin_id: admin.adminId, member_id: member.id, details: {} })]);
  return NextResponse.json({ ok: true, memberId: member.id });
}
export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const body = await request.json().catch(() => null); const memberId = String(body?.memberId ?? ""); if (!memberId) return NextResponse.json({ error: "Account is required." }, { status: 400 });
  const db = supabaseAdmin(); const { data: target } = await db.from("members").select("managed_by_admin_id").eq("id", memberId).eq("account_source", "admin_managed").maybeSingle(); if (!target || (admin.role !== "superadmin" && target.managed_by_admin_id !== admin.adminId)) return NextResponse.json({ error: "You cannot manage this account." }, { status: 403 });
  const sendAsEnabled = Boolean(body.sendAsEnabled); const { error } = await db.from("members").update({ send_as_enabled: sendAsEnabled, status: body.status === "inactive" ? "inactive" : "active" }).eq("id", memberId); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("managed_member_authorizations").upsert({ admin_id: admin.adminId, member_id: memberId, can_send_as: sendAsEnabled, granted_by: admin.adminId }); await db.from("community_audit_log").insert({ action: "managed_account_modified", admin_id: admin.adminId, member_id: memberId, details: { sendAsEnabled } }); return NextResponse.json({ ok: true });
}
