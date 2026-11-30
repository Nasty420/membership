import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { hashMemberSecret, validatePassword } from "@/lib/memberCredentials";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const passwordError = validatePassword(body?.password);
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

  const supabase = supabaseAdmin();
  const [{ data: member }, { data: existing, error: credentialLookupError }] = await Promise.all([
    supabase.from("members").select("id").eq("id", id).maybeSingle(),
    supabase
      .from("member_access_credentials")
      .select("member_id, password_hash")
      .eq("member_id", id)
      .maybeSingle(),
  ]);

  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  if (credentialLookupError) {
    console.error("Admin credential reset lookup failed", credentialLookupError);
    return NextResponse.json({ error: "Could not reset the member password." }, { status: 500 });
  }

  const derived = await hashMemberSecret(body.password);
  const passwordUpdate = {
    password_hash: derived.hash,
    password_salt: derived.salt,
    password_updated_at: new Date().toISOString(),
  };
  const { error: saveError } = existing
    ? await supabase.from("member_access_credentials").update(passwordUpdate).eq("member_id", id)
    : await supabase.from("member_access_credentials").insert({ member_id: id, ...passwordUpdate });

  if (saveError) {
    console.error("Admin credential reset failed", saveError);
    return NextResponse.json({ error: "Could not reset the member password." }, { status: 500 });
  }

  const { error: auditError } = await supabase.from("member_credential_reset_audit_log").insert({
    member_id: id,
    admin_id: admin.adminId,
    credential_type: "password",
    action: existing?.password_hash ? "reset" : "set",
  });
  if (auditError) {
    console.error("Admin credential reset audit failed", auditError);
    return NextResponse.json({ error: "Password changed, but its audit record could not be created." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, message: existing?.password_hash ? "Password reset." : "Password set." });
}
