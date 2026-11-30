import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";
import { hashMemberSecret, validatePassword, validatePin, verifyMemberSecret } from "@/lib/memberCredentials";

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("member_access_credentials")
    .select("password_hash, pin_hash, password_updated_at, pin_updated_at")
    .eq("member_id", member.memberId).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load security settings." }, { status: 500 });
  return NextResponse.json({
    passwordSet: Boolean(data?.password_hash), pinSet: Boolean(data?.pin_hash),
    passwordUpdatedAt: data?.password_updated_at ?? null, pinUpdatedAt: data?.pin_updated_at ?? null,
  });
}

export async function PUT(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== "password" && action !== "pin") return NextResponse.json({ error: "Choose a security setting to update." }, { status: 400 });

  const validationError = action === "password" ? validatePassword(body?.value) : validatePin(body?.value);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  const value = body.value as string;
  const supabase = supabaseAdmin();
  const { data: existing, error } = await supabase.from("member_access_credentials")
    .select("member_id, password_hash, password_salt, pin_hash, pin_salt").eq("member_id", member.memberId).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not update security settings." }, { status: 500 });

  if (existing?.password_hash || existing?.pin_hash) {
    const current = typeof body?.currentCredential === "string" ? body.currentCredential : "";
    const currentIsValid = await verifyMemberSecret(current, existing.password_salt, existing.password_hash)
      || await verifyMemberSecret(current, existing.pin_salt, existing.pin_hash);
    if (!currentIsValid) return NextResponse.json({ error: "Enter your current password or PIN to make this change." }, { status: 401 });
  }

  const derived = await hashMemberSecret(value);
  const update = action === "password"
    ? { password_hash: derived.hash, password_salt: derived.salt, password_updated_at: new Date().toISOString() }
    : { pin_hash: derived.hash, pin_salt: derived.salt, pin_updated_at: new Date().toISOString() };
  // Do not use a broad credential update: a member can only create a row for
  // their own session-bound UUID, or update that exact existing row. This
  // keeps every password/PIN completely independent between members.
  const saveResult = existing
    ? await supabase.from("member_access_credentials").update(update).eq("member_id", member.memberId)
    : await supabase.from("member_access_credentials").insert({ member_id: member.memberId, ...update });
  const saveError = saveResult.error;
  if (saveError) {
    console.error("Member credential update failed", saveError);
    return NextResponse.json({ error: "Could not update security settings." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, message: action === "password" ? "Password saved." : "PIN saved." });
}
