import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createMemberAccessChallenge, createMemberSession, destroyMemberAccessChallenge } from "@/lib/session";
import { checkRateLimit, recordAttempt } from "@/lib/rateLimit";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

const GENERIC_RATE_LIMIT_MESSAGE =
  "Too many attempts. Please try again later or contact the organization administration.";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const registrationNumberRaw = body?.registrationNumber;

  if (!hasRegistrationNumber(registrationNumberRaw)) {
    return NextResponse.json({ error: "Please enter a valid registration number." }, { status: 400 });
  }
  const registrationNumber = normalizeRegistrationNumber(registrationNumberRaw);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const { allowed } = await checkRateLimit(ip, registrationNumber);
  if (!allowed) {
    return NextResponse.json({ error: GENERIC_RATE_LIMIT_MESSAGE }, { status: 429 });
  }

  const supabase = supabaseAdmin();
  const { data: member, error } = await supabase
    .from("members")
    .select("id, status, registration_number, first_name, last_name, display_name, profile_photo_url")
    .eq("registration_number_normalized", registrationNumber)
    .maybeSingle();

  if (error) {
    console.error("Member registration-number lookup failed", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  if (!member) {
    await recordAttempt(ip, registrationNumber, false);
    return NextResponse.json(
      { error: "Registration number not found. Please contact the organization administration." },
      { status: 404 }
    );
  }

  if (member.status === "inactive") {
    await recordAttempt(ip, registrationNumber, false);
    return NextResponse.json(
      { error: "Your membership account is currently inactive. Please contact the organization administration." },
      { status: 403 }
    );
  }

  if (member.status === "suspended") {
    await recordAttempt(ip, registrationNumber, false);
    return NextResponse.json(
      { error: "Your membership account is currently suspended." },
      { status: 403 }
    );
  }

  if (member.status === "archived") {
    await recordAttempt(ip, registrationNumber, false);
    return NextResponse.json(
      { error: "Registration number not found. Please contact the organization administration." },
      { status: 404 }
    );
  }

  const { data: credentials, error: credentialsError } = await supabase
    .from("member_access_credentials")
    .select("password_hash, pin_hash")
    .eq("member_id", member.id)
    .maybeSingle();

  if (credentialsError) {
    console.error("Member credential lookup failed", credentialsError);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  const hasCredential = Boolean(credentials?.password_hash || credentials?.pin_hash);
  if (hasCredential) {
    await createMemberAccessChallenge({ memberId: member.id, registrationNumber: member.registration_number });
    return NextResponse.json({ ok: true, redirectTo: `/membership-access/verify?remember=${body?.remember ? "1" : "0"}` });
  }

  // Existing members who have not enrolled a credential can enter once to set
  // one up. After enrollment, registration number alone never creates a session.
  await recordAttempt(ip, registrationNumber, true);
  // A previous member's expired or abandoned verification flow must not leave
  // this browser looking as though the newly accessed account needs a secret.
  await destroyMemberAccessChallenge();
  await createMemberSession({
    memberId: member.id,
    registrationNumber: member.registration_number,
  });

  return NextResponse.json({ ok: true, redirectTo: "/dashboard", account: { registrationNumber: member.registration_number, displayName: member.display_name || [member.first_name, member.last_name].filter(Boolean).join(" ") || member.registration_number, profilePhotoUrl: member.profile_photo_url ?? null } });
}
