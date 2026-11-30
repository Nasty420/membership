import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createMemberSession, destroyMemberAccessChallenge, getMemberAccessChallenge } from "@/lib/session";
import { checkRateLimit, recordAttempt } from "@/lib/rateLimit";
import { verifyMemberSecret } from "@/lib/memberCredentials";
import { normalizeRegistrationNumber } from "@/lib/registrationNumber";

const RATE_LIMIT_MESSAGE = "Too many attempts. Please try again later or contact the organization administration.";

export async function POST(req: NextRequest) {
  const challenge = await getMemberAccessChallenge();
  if (!challenge) return NextResponse.json({ error: "Your access check expired. Enter your registration number again." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (!password && !pin) return NextResponse.json({ error: "Enter your password or PIN." }, { status: 400 });

  const registrationNumber = normalizeRegistrationNumber(challenge.registrationNumber);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { allowed } = await checkRateLimit(ip, registrationNumber);
  if (!allowed) return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429 });

  const supabase = supabaseAdmin();
  const [{ data: member }, { data: credentials, error }] = await Promise.all([
    supabase.from("members").select("id, status, registration_number, first_name, last_name, display_name, profile_photo_url").eq("id", challenge.memberId).maybeSingle(),
    supabase.from("member_access_credentials").select("password_hash, password_salt, pin_hash, pin_salt").eq("member_id", challenge.memberId).maybeSingle(),
  ]);
  if (error) {
    console.error("Member credential verification lookup failed", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
  if (!member || member.status !== "active" || !credentials) {
    await destroyMemberAccessChallenge();
    return NextResponse.json({ error: "Your membership account is not accessible." }, { status: 403 });
  }

  // The selected credential is verified only against the credential record
  // whose member_id is in this registration-number challenge. There is no
  // account-wide or shared password/PIN fallback.
  const valid = password
    ? await verifyMemberSecret(password, credentials.password_salt, credentials.password_hash)
    : await verifyMemberSecret(pin, credentials.pin_salt, credentials.pin_hash);
  if (!valid) {
    await recordAttempt(ip, registrationNumber, false);
    return NextResponse.json({ error: "The credentials could not be verified. Please try again." }, { status: 401 });
  }

  await recordAttempt(ip, registrationNumber, true);
  await supabase.from("members").update({ last_sign_in_at: new Date().toISOString() }).eq("id", member.id);
  await createMemberSession({ memberId: member.id, registrationNumber: member.registration_number });
  await destroyMemberAccessChallenge();
  return NextResponse.json({ ok: true, redirectTo: "/dashboard", account: { registrationNumber: member.registration_number, displayName: member.display_name || [member.first_name, member.last_name].filter(Boolean).join(" ") || member.registration_number, profilePhotoUrl: member.profile_photo_url ?? null } });
}
