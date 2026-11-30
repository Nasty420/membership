import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireActiveMember } from "@/lib/memberAccess";

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const amount = Number(body?.amount);
  const donationMethodId = typeof body?.donationMethodId === "string" ? body.donationMethodId : null;
  const note = typeof body?.note === "string" ? body.note : null;

  if (!amount || amount <= 0) {
    return NextResponse.json({ error: "Enter a valid donation amount." }, { status: 400 });
  }

  const supabase = supabaseAdmin();
  const { data: donation, error } = await supabase
    .from("donations")
    .insert({
      member_id: member.memberId,
      amount,
      donation_method_id: donationMethodId,
      note,
      status: "pending",
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: "Could not submit donation." }, { status: 500 });

  return NextResponse.json({ ok: true, donation });
}

export async function GET() {
  // Returns the configured, active donation methods so the member can choose one.
  const supabaseAdmin_ = supabaseAdmin();
  const { data } = await supabaseAdmin_.from("donation_methods").select("id, name, instructions").eq("is_active", true);
  return NextResponse.json({ methods: data ?? [] });
}
