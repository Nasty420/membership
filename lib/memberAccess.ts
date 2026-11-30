import { getMemberSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/server";

/**
 * Verifies the signed member session and the member's current account status.
 * Use this for every member-facing write so a session issued before a later
 * suspension or deactivation cannot continue to create requests.
 */
export async function requireActiveMember(): Promise<{ memberId: string } | null> {
  const session = await getMemberSession();
  if (!session) return null;

  const { data: member } = await supabaseAdmin()
    .from("members")
    .select("id, status")
    .eq("id", session.memberId)
    .maybeSingle();

  if (!member || member.status !== "active") return null;
  return { memberId: member.id };
}
