import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supportedCountryCodes } from "@/lib/countries";
import { withMembershipHistoryLabels } from "@/lib/membershipHistory";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  const supabase = supabaseAdmin();

  const [
    { data: member, error },
    { data: benefits },
    { data: assets },
    { data: documents },
    { data: balance },
    { data: membershipDepositBalance },
    { data: transactions },
    { data: withdrawals },
    { data: topups },
    { data: donations },
    { data: history },
    { data: fieldValues },
    { data: credentials },
    { data: actionWarning },
    { data: communityMemberships },
  ] = await Promise.all([
    supabase
      .from("members")
      .select(
        "*, membership_levels(id, name), positions(id, name), branches(id, name)"
      )
      .eq("id", id)
      .single(),
    supabase.from("member_benefits").select("*, benefits(id, name, description)").eq("member_id", id),
    supabase.from("member_assets").select("*").eq("member_id", id).order("date_assigned", { ascending: false }),
    supabase.from("member_documents").select("*").eq("member_id", id).order("uploaded_at", { ascending: false }),
    supabase.from("member_balances").select("*").eq("member_id", id).maybeSingle(),
    supabase.from("membership_deposit_balances").select("*").eq("member_id", id).maybeSingle(),
    supabase.from("member_transactions").select("*").eq("member_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("withdrawal_requests").select("*").eq("member_id", id).order("requested_at", { ascending: false }),
    supabase.from("topup_requests").select("*").eq("member_id", id).order("requested_at", { ascending: false }),
    supabase.from("donations").select("*").eq("member_id", id).order("requested_at", { ascending: false }),
    supabase.from("membership_history").select("*").eq("member_id", id).order("changed_at", { ascending: false }),
    supabase.from("member_field_values").select("field_id, value").eq("member_id", id),
    supabase.from("member_access_credentials").select("password_hash, pin_hash").eq("member_id", id).maybeSingle(),
    supabase.from("member_action_warnings").select("id, termination_at, note, created_at").eq("member_id", id).is("resolved_at", null).maybeSingle(),
    supabase.from("community_members").select("community_id, role, status, communities(id, name)").eq("member_id", id).neq("status", "removed").order("joined_at"),
  ]);

  if (error || !member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  const labelledHistory = await withMembershipHistoryLabels(supabase, history ?? []);

  return NextResponse.json({
    member,
    benefits,
    assets,
    documents,
    balance,
    membershipDepositBalance,
    transactions,
    withdrawals,
    topups,
    donations,
    history: labelledHistory,
    fieldValues,
    security: {
      passwordSet: Boolean(credentials?.password_hash),
      pinSet: Boolean(credentials?.pin_hash),
    },
    actionWarning,
    communityMemberships: communityMemberships ?? [],
  });
}

// ---------------------------------------------------------------------------
// PATCH: update member info (NOT registration number — see
// /api/admin/members/[id]/change-registration for that audited flow).
// Logs level/position/status/branch changes to membership_history.
// ---------------------------------------------------------------------------
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const supabase = supabaseAdmin();
  if (body.action === "setActionWarning") {
    const terminationAt = new Date(String(body.terminationAt ?? ""));
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (Number.isNaN(terminationAt.getTime()) || terminationAt.getTime() <= Date.now()) return NextResponse.json({ error: "Choose a future termination date." }, { status: 400 });
    if (!note || note.length > 1000) return NextResponse.json({ error: "Enter a warning note of up to 1,000 characters." }, { status: 400 });
    const { data: current, error: lookupError } = await supabase.from("member_action_warnings").select("id").eq("member_id", id).is("resolved_at", null).maybeSingle();
    if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });
    const values = { termination_at: terminationAt.toISOString(), note, created_by: admin.adminId };
    const { error } = current
      ? await supabase.from("member_action_warnings").update(values).eq("id", current.id)
      : await supabase.from("member_action_warnings").insert({ member_id: id, ...values });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "resolveActionWarning") {
    const { error } = await supabase.from("member_action_warnings").update({ resolved_at: new Date().toISOString(), resolved_by: admin.adminId }).eq("member_id", id).is("resolved_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "setCommunityMessageAccess") {
    const communityId = typeof body.communityId === "string" ? body.communityId : "";
    const status = body.status === "suspended" ? "suspended" : body.status === "removed" ? "removed" : "active";
    if (!communityId) return NextResponse.json({ error: "Choose a community." }, { status: 400 });
    const { error } = await supabase.from("community_members").update({ status }).eq("community_id", communityId).eq("member_id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await supabase.from("community_audit_log").insert({ action: status === "removed" ? "community_member_removed" : status === "suspended" ? "community_member_suspended" : "community_member_restored", admin_id: admin.adminId, member_id: id, community_id: communityId, details: {} });
    return NextResponse.json({ ok: true });
  }

  if ("registrationNumber" in body) {
    return NextResponse.json(
      { error: "Use the Change Registration Number action to update this field." },
      { status: 400 }
    );
  }

  if ("countryCode" in body) {
    if (typeof body.countryCode !== "string") {
      return NextResponse.json({ error: "Country code must be a text value." }, { status: 400 });
    }
    const countryCode = body.countryCode.trim().toUpperCase();
    if (countryCode && !supportedCountryCodes.has(countryCode)) {
      return NextResponse.json(
        { error: "Choose a country in Africa, Europe, or the Americas." },
        { status: 400 }
      );
    }
    body.countryCode = countryCode || null;
  }
  if ("membershipDeadline" in body && body.membershipDeadline !== null && body.membershipDeadline !== "" && (typeof body.membershipDeadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.membershipDeadline) || Number.isNaN(Date.parse(`${body.membershipDeadline}T00:00:00Z`)))) {
    return NextResponse.json({ error: "Enter a valid membership deadline." }, { status: 400 });
  }
  if ("membershipDeadline" in body) body.membershipDeadline = body.membershipDeadline || null;

  const { data: before } = await supabase
    .from("members")
    .select("membership_level_id, position_id, status, branch_id, membership_deadline")
    .eq("id", id)
    .single();
  if (before && "membershipDeadline" in body && body.membershipDeadline !== before.membership_deadline && (typeof body.deadlineReason !== "string" || !body.deadlineReason.trim())) return NextResponse.json({ error: "A reason is required when changing a membership deadline." }, { status: 400 });

  const updatable: Record<string, unknown> = {};
  const fieldMap: Record<string, string> = {
    firstName: "first_name",
    lastName: "last_name",
    displayName: "display_name",
    profilePhotoUrl: "profile_photo_url",
    dateOfBirth: "date_of_birth",
    membershipStartDate: "membership_start_date",
    membershipDeadline: "membership_deadline",
    membershipLevelId: "membership_level_id",
    positionId: "position_id",
    branchId: "branch_id",
    status: "status",
    email: "email",
    phone: "phone",
    address: "address",
    biography: "biography",
    publicDirectoryVisible: "public_directory_visible",
    notes: "notes",
    countryCode: "country_code",
  };
  for (const [key, column] of Object.entries(fieldMap)) {
    if (key in body) updatable[column] = body[key];
  }

  const { data: updated, error } = await supabase.from("members").update(updatable).eq("id", id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (before && "membership_deadline" in updatable && updatable.membership_deadline !== before.membership_deadline) {
    await supabase.from("membership_extension_audit_log").insert({ member_id: id, admin_id: admin.adminId, action: "deadline_changed", previous_value: { deadline: before.membership_deadline }, new_value: { deadline: updatable.membership_deadline || null }, reason: typeof body.deadlineReason === "string" ? body.deadlineReason.trim() : null });
  }

  if (before) {
    const historyRows = [];
    if ("membership_level_id" in updatable && updatable.membership_level_id !== before.membership_level_id) {
      historyRows.push({ member_id: id, change_type: "level", old_value: before.membership_level_id, new_value: updatable.membership_level_id, changed_by: admin.adminId });
    }
    if ("position_id" in updatable && updatable.position_id !== before.position_id) {
      historyRows.push({ member_id: id, change_type: "position", old_value: before.position_id, new_value: updatable.position_id, changed_by: admin.adminId });
    }
    if ("status" in updatable && updatable.status !== before.status) {
      historyRows.push({ member_id: id, change_type: "status", old_value: before.status, new_value: updatable.status, changed_by: admin.adminId });
    }
    if ("branch_id" in updatable && updatable.branch_id !== before.branch_id) {
      historyRows.push({ member_id: id, change_type: "branch", old_value: before.branch_id, new_value: updatable.branch_id, changed_by: admin.adminId });
    }
    if (historyRows.length > 0) await supabase.from("membership_history").insert(historyRows);
  }

  // Custom field values, if provided
  if (Array.isArray(body.customFields)) {
    for (const f of body.customFields as { fieldId: string; value: string }[]) {
      await supabase.from("member_field_values").upsert({ member_id: id, field_id: f.fieldId, value: f.value });
    }
  }

  return NextResponse.json({ ok: true, member: updated });
}
