import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/server";

/**
 * Verifies the caller is authenticated via Supabase Auth AND present in
 * admin_users. Returns the admin's user id, or null if not an admin.
 * Use this at the top of every /api/admin/* route.
 */
export async function requireAdmin(): Promise<{ adminId: string; role: "admin" | "superadmin" } | null> {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {}, // read-only in API route context
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = supabaseAdmin();
  const { data: adminRow } = await admin.from("admin_users").select("id, role").eq("id", user.id).maybeSingle();
  if (!adminRow) return null;

  return { adminId: user.id, role: adminRow.role === "superadmin" ? "superadmin" : "admin" };
}
