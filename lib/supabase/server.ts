import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. SERVER-SIDE ONLY. Bypasses RLS, so every route that
 * uses this MUST manually scope queries (e.g. .eq("id", memberId) using a
 * memberId that came from a verified session, never from client input).
 * Never import this file from a "use client" component.
 */
export function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}
