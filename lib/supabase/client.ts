import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser client for the ADMIN panel only, using real Supabase Auth
 * (email/password or SSO) plus RLS `is_admin()` policies. Never used for
 * member-facing registration-number flows — those go through server API
 * routes backed by lib/supabase/server.ts + lib/session.ts instead.
 */
export function supabaseBrowser() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
