import { NextRequest, NextResponse } from "next/server";
import { getMemberSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const session = await getMemberSession(); if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const db = supabaseAdmin(); const [{ data: preferences }, { data: subscriptions }, { data: mutes }] = await Promise.all([
    db.from("member_notification_preferences").select("*").eq("member_id", session.memberId).maybeSingle(),
    db.from("push_subscriptions").select("id, endpoint, user_agent, device_label, active, created_at, last_used_at").eq("member_id", session.memberId).eq("active", true).order("created_at", { ascending: false }),
    db.from("community_notification_mutes").select("community_id, communities(name)").eq("member_id", session.memberId),
  ]);
  return NextResponse.json({ preferences: preferences ?? { community_messages: true, replies: true, mentions: true, announcements: true, membership_updates: true, sound_enabled: true, push_enabled: true }, subscriptions: subscriptions ?? [], mutedCommunities: mutes ?? [], vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null });
}

export async function PUT(request: NextRequest) {
  const session = await getMemberSession(); if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const body = await request.json().catch(() => null); if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const fields = ["community_messages", "replies", "mentions", "announcements", "membership_updates", "sound_enabled", "push_enabled"];
  const values: Record<string, boolean | string> = { member_id: session.memberId }; for (const field of fields) if (typeof body[field] === "boolean") values[field] = body[field];
  const { error } = await supabaseAdmin().from("member_notification_preferences").upsert(values); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const session = await getMemberSession(); if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const body = await request.json().catch(() => null); const subscription = body?.subscription;
  const endpoint = typeof subscription?.endpoint === "string" ? subscription.endpoint : ""; const p256dh = subscription?.keys?.p256dh; const auth = subscription?.keys?.auth;
  if (!endpoint || typeof p256dh !== "string" || typeof auth !== "string") return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  const { error } = await supabaseAdmin().from("push_subscriptions").upsert({ member_id: session.memberId, endpoint, p256dh, auth, user_agent: typeof body.userAgent === "string" ? body.userAgent.slice(0, 500) : null, device_label: typeof body.deviceLabel === "string" ? body.deviceLabel.slice(0, 120) : null, active: true, last_used_at: new Date().toISOString() }, { onConflict: "endpoint" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const session = await getMemberSession(); if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 }); const body = await request.json().catch(() => null); const endpoint = typeof body?.endpoint === "string" ? body.endpoint : ""; if (!endpoint) return NextResponse.json({ error: "Subscription endpoint is required." }, { status: 400 });
  const { error } = await supabaseAdmin().from("push_subscriptions").update({ active: false }).eq("member_id", session.memberId).eq("endpoint", endpoint); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true });
}
