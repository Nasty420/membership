import { supabaseAdmin } from "@/lib/supabase/server";

const WINDOW_MINUTES = 15;
const MAX_ATTEMPTS_PER_IP = 8;
const MAX_ATTEMPTS_PER_REG_NUMBER = 5;

/**
 * Checks recent access_attempts for this IP and this registration number.
 * Returns { allowed: false } if either threshold is exceeded, without
 * revealing which one — callers should show a single generic message.
 */
export async function checkRateLimit(ip: string, registrationNumber: string) {
  const supabase = supabaseAdmin();
  const since = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();

  const [{ count: ipCount }, { count: regCount }] = await Promise.all([
    supabase
      .from("access_attempts")
      .select("id", { count: "exact", head: true })
      .eq("ip_address", ip)
      .eq("success", false)
      .gte("attempted_at", since),
    supabase
      .from("access_attempts")
      .select("id", { count: "exact", head: true })
      .eq("registration_number_attempted", registrationNumber)
      .eq("success", false)
      .gte("attempted_at", since),
  ]);

  if ((ipCount ?? 0) >= MAX_ATTEMPTS_PER_IP || (regCount ?? 0) >= MAX_ATTEMPTS_PER_REG_NUMBER) {
    return { allowed: false as const };
  }
  return { allowed: true as const };
}

export async function recordAttempt(ip: string, registrationNumber: string, success: boolean) {
  const supabase = supabaseAdmin();
  await supabase.from("access_attempts").insert({
    ip_address: ip,
    registration_number_attempted: registrationNumber,
    success,
  });
}
