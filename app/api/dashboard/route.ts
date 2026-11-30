import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getMemberSession } from "@/lib/session";
import { withMembershipHistoryLabels } from "@/lib/membershipHistory";

export async function GET() {
  const session = await getMemberSession();
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const memberId = session.memberId; // trusted, server-verified — never from client input

  const supabase = supabaseAdmin();

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select(
      `id, registration_number, first_name, last_name, display_name, profile_photo_url,
       membership_start_date, membership_deadline, membership_level_id, position_id, branch_id, status, biography,
       membership_levels ( id, name ),
       positions ( id, name ),
       branches ( id, name )`
    )
    .eq("id", memberId)
    .single();

  if (memberError || !member || member.status !== "active") {
    return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  }

  const [
    { data: visibilityRows },
    { data: benefits },
    { data: levelBenefits },
    { data: assets },
    { data: documents },
    { data: balance },
    { data: transactions },
    { data: announcements },
    { data: history },
    { data: fieldDefs },
    { data: fieldValues },
    { data: organization },
    { data: actionWarning },
  ] = await Promise.all([
    supabase.from("dashboard_visibility_settings").select("key, visible"),
    supabase.from("member_benefits").select("id, source, assigned_at, benefits ( id, name, description )").eq("member_id", memberId),
    member.membership_level_id
      ? supabase
          .from("membership_level_benefits")
          .select("benefit_id, benefits ( id, name, description )")
          .eq("membership_level_id", member.membership_level_id)
      : Promise.resolve({ data: [] }),
    supabase.from("member_assets").select("*").eq("member_id", memberId).order("date_assigned", { ascending: false }),
    supabase.from("member_documents").select("id, title, storage_path, uploaded_at").eq("member_id", memberId).eq("available_to_member", true),
    supabase.from("member_balances").select("*").eq("member_id", memberId).maybeSingle(),
    supabase.from("member_transactions").select("*").eq("member_id", memberId).order("created_at", { ascending: false }).limit(100),
    supabase.from("announcements").select("id, title, body, audience, audience_ref_id, published_at").eq("is_active", true).order("published_at", { ascending: false }).limit(20),
    supabase.from("membership_history").select("*").eq("member_id", memberId).order("changed_at", { ascending: false }),
    supabase.from("member_field_definitions").select("*").eq("visible_on_dashboard", true),
    supabase.from("member_field_values").select("field_id, value").eq("member_id", memberId),
    supabase.from("organization_settings").select("name, logo_url, support_email, support_phone, support_message").eq("id", true).maybeSingle(),
    supabase.from("member_action_warnings").select("termination_at, note").eq("member_id", memberId).is("resolved_at", null).maybeSingle(),
  ]);

  const visibility: Record<string, boolean> = {};
  for (const row of visibilityRows ?? []) visibility[row.key] = row.visible;
  const show = (key: string) => visibility[key] !== false;

  const customFields = (fieldDefs ?? []).map((def) => ({
    label: def.label,
    value: (fieldValues ?? []).find((v) => v.field_id === def.id)?.value ?? null,
  }));

  const benefitById = new Map<string, any>();
  for (const benefit of levelBenefits ?? []) {
    const benefitDetails = Array.isArray(benefit.benefits) ? benefit.benefits[0] : benefit.benefits;
    if (benefitDetails) {
      benefitById.set(benefit.benefit_id, {
        ...benefit,
        benefits: benefitDetails,
        id: `level-${benefit.benefit_id}`,
        source: "level",
      });
    }
  }
  for (const benefit of benefits ?? []) {
    const benefitDetails = Array.isArray(benefit.benefits) ? benefit.benefits[0] : benefit.benefits;
    if (benefitDetails) {
      benefitById.set(benefitDetails.id, { ...benefit, benefits: benefitDetails });
    }
  }

  const applicableAnnouncements = (announcements ?? []).filter(
    (announcement) =>
      announcement.audience === "all" ||
      (announcement.audience === "level" && announcement.audience_ref_id === member.membership_level_id) ||
      (announcement.audience === "branch" && announcement.audience_ref_id === member.branch_id)
  );

  const labelledHistory = await withMembershipHistoryLabels(supabase, history ?? []);
  const { data: withdrawalEligibility } = await supabase.rpc("get_member_withdrawal_item_eligibility", { p_member_id: memberId });
  const availableBalance = Math.max(0, Number(balance?.current_balance ?? 0) - Number(balance?.pending_withdrawals ?? 0));
  const accountNotices = [
    actionWarning ? { type: "termination", title: "Action required to protect your membership", body: `${actionWarning.note} Your membership may be permanently terminated on ${new Date(actionWarning.termination_at).toLocaleDateString()}.`, action: "My Membership" } : null,
    availableBalance > 0 ? { type: "balance", title: "You have funds available to withdraw", body: `Your available balance is $${availableBalance.toFixed(2)}. Submit a withdrawal request when you are ready.`, action: "My Balance" } : null,
    withdrawalEligibility && !withdrawalEligibility.eligible ? { type: "items", title: "Complete your membership items", body: `Purchase the required items${withdrawalEligibility.missingItems?.length ? `: ${withdrawalEligibility.missingItems.map((item: any) => item.name).join(", ")}` : ""} to become eligible for withdrawal.`, action: "My Items" } : null,
  ].filter(Boolean);

  return NextResponse.json({
    profile: {
      firstName: member.first_name,
      lastName: member.last_name,
      displayName: member.display_name,
      profilePhotoUrl: member.profile_photo_url,
      registrationNumber: show("registration_number") ? member.registration_number : null,
      membershipLevel: show("membership_level") ? member.membership_levels : null,
      position: show("position") ? member.positions : null,
      branch: member.branches,
      joinDate: show("join_date") ? member.membership_start_date : null,
      membershipDeadline: member.membership_deadline ?? null,
      status: member.status,
      biography: member.biography,
      customFields,
    },
    benefits: show("benefits") ? Array.from(benefitById.values()) : [],
    items: show("items") ? assets : [],
    documents: show("documents") ? documents : [],
    balance: show("balance") ? balance ?? { current_balance: 0, total_credits: 0, total_debits: 0, pending_withdrawals: 0 } : null,
    transactions: show("transactions") ? transactions : [],
    announcements: show("announcements") ? applicableAnnouncements : [],
    membershipHistory: show("membership_history") ? labelledHistory : [],
    visibility,
    organization: { name: organization?.name ?? "Membership Portal", logoUrl: organization?.logo_url ?? null },
    support: { email: organization?.support_email ?? null, phone: organization?.support_phone ?? null, message: organization?.support_message ?? null },
    accountNotices,
  });
}
