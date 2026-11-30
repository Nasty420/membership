import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supportedCountryCodes } from "@/lib/countries";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

// ---------------------------------------------------------------------------
// GET /api/admin/members?q=...&level=...&position=...&branch=...&status=...
// Search by registration number, name, email, phone, level, position,
// branch, or status. Registration number is the primary identifier.
// ---------------------------------------------------------------------------
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const level = searchParams.get("level");
  const position = searchParams.get("position");
  const branch = searchParams.get("branch");
  const status = searchParams.get("status");

  const supabase = supabaseAdmin();
  let query = supabase
    .from("members")
    .select(
      "id, registration_number, first_name, last_name, email, phone, status, last_sign_in_at, membership_levels(name), positions(name), branches(name)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (q) {
    query = query.or(
      `registration_number.ilike.%${q}%,first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`
    );
  }
  if (level) query = query.eq("membership_level_id", level);
  if (position) query = query.eq("position_id", position);
  if (branch) query = query.eq("branch_id", branch);
  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ members: data });
}

// ---------------------------------------------------------------------------
// POST /api/admin/members
// Admin pre-registers a member with an EXISTING registration number. The
// exact number entered is stored — never auto-generated or altered.
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const registrationNumber = typeof body?.registrationNumber === "string" ? body.registrationNumber.trim() : "";

  if (!hasRegistrationNumber(registrationNumber)) {
    return NextResponse.json({ error: "Registration number is required." }, { status: 400 });
  }

  const countryCode = typeof body.countryCode === "string"
    ? body.countryCode.trim().toUpperCase()
    : "";
  if (countryCode && !supportedCountryCodes.has(countryCode)) {
    return NextResponse.json(
      { error: "Choose a country in Africa, Europe, or the Americas." },
      { status: 400 }
    );
  }

  const supabase = supabaseAdmin();
  const normalizedRegistrationNumber = normalizeRegistrationNumber(registrationNumber);

  // Explicit pre-check for a friendly error message; the DB unique
  // constraint is the real enforcement (race-condition safe).
  const { data: existing } = await supabase
    .from("members")
    .select("id")
    .eq("registration_number_normalized", normalizedRegistrationNumber)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ error: "Registration number already exists." }, { status: 409 });
  }

  const { data: member, error } = await supabase
    .from("members")
    .insert({
      registration_number: registrationNumber,
      first_name: body.firstName ?? null,
      last_name: body.lastName ?? null,
      display_name: body.displayName ?? null,
      profile_photo_url: body.profilePhotoUrl ?? null,
      date_of_birth: body.dateOfBirth ?? null,
      membership_start_date: body.membershipStartDate ?? null,
      membership_level_id: body.membershipLevelId ?? null,
      position_id: body.positionId ?? null,
      branch_id: body.branchId ?? null,
      status: body.status ?? "active",
      email: body.email ?? null,
      phone: body.phone ?? null,
      address: body.address ?? null,
      biography: body.biography ?? null,
      public_directory_visible: body.publicDirectoryVisible ?? false,
      notes: body.notes ?? null,
      country_code: countryCode || null,
      created_by: admin.adminId,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      // unique_violation — caught the race condition the pre-check missed
      return NextResponse.json({ error: "Registration number already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Custom field values, if provided
  if (Array.isArray(body.customFields) && body.customFields.length > 0) {
    await supabase.from("member_field_values").insert(
      body.customFields.map((f: { fieldId: string; value: string }) => ({
        member_id: member.id,
        field_id: f.fieldId,
        value: f.value,
      }))
    );
  }

  // Initialize a balance row so downstream reads never null out
  await supabase.from("member_balances").insert({ member_id: member.id });

  return NextResponse.json({ ok: true, member });
}
