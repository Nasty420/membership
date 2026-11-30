import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const { data, error } = await supabaseAdmin()
    .from("organization_settings")
    .select("name, logo_url, support_email, support_phone, support_message")
    .eq("id", true)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load organization details." }, { status: 500 });
  return NextResponse.json(data ?? { name: "Membership Portal", logo_url: null, support_email: null, support_phone: null, support_message: null });
}
