import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/adminAuth";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

// ---------------------------------------------------------------------------
// POST /api/admin/members/[id]/change-registration
// Explicit action, separate from the general PATCH, because registration
// numbers are stable organization identifiers by default. Since every
// related table (assets, benefits, documents, transactions, etc.) points
// at the internal member UUID and not the registration number, nothing is
// disconnected by this change — only the members.registration_number
// column and the audit trail are touched.
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const newRegistrationNumber = typeof body?.newRegistrationNumber === "string" ? body.newRegistrationNumber.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason : null;

  if (!hasRegistrationNumber(newRegistrationNumber)) {
    return NextResponse.json({ error: "New registration number is required." }, { status: 400 });
  }

  const supabase = supabaseAdmin();

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select("id, registration_number")
    .eq("id", id)
    .single();

  if (memberError || !member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  const normalizedNewRegistrationNumber = normalizeRegistrationNumber(newRegistrationNumber);
  if (normalizeRegistrationNumber(member.registration_number) === normalizedNewRegistrationNumber) {
    return NextResponse.json({ error: "New registration number is the same as the current one." }, { status: 400 });
  }

  const { data: conflict } = await supabase
    .from("members")
    .select("id")
    .eq("registration_number_normalized", normalizedNewRegistrationNumber)
    .maybeSingle();

  if (conflict) {
    return NextResponse.json({ error: "Registration number already exists." }, { status: 409 });
  }

  const oldRegistrationNumber = member.registration_number;

  const { data: updated, error: updateError } = await supabase
    .from("members")
    .update({ registration_number: newRegistrationNumber })
    .eq("id", id)
    .select()
    .single();

  if (updateError) {
    if (updateError.code === "23505") {
      return NextResponse.json({ error: "Registration number already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await supabase.from("registration_number_audit_log").insert({
    member_id: id,
    old_registration_number: oldRegistrationNumber,
    new_registration_number: newRegistrationNumber,
    changed_by: admin.adminId,
    reason,
  });

  return NextResponse.json({ ok: true, member: updated });
}
