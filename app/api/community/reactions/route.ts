import { NextRequest, NextResponse } from "next/server";
import { getMemberSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const messageId = typeof body?.messageId === "string" ? body.messageId : "";
  const reaction = typeof body?.reaction === "string" ? body.reaction.trim() : "";
  if (!messageId || !reaction || reaction.length > 16) return NextResponse.json({ error: "Choose a valid reaction." }, { status: 400 });
  const db = supabaseAdmin();
  const { data: message } = await db.from("community_messages").select("community_id").eq("id", messageId).is("deleted_at", null).maybeSingle();
  if (!message) return NextResponse.json({ error: "Message not found." }, { status: 404 });
  const { data: access } = await db.from("community_members").select("member_id").eq("community_id", message.community_id).eq("member_id", session.memberId).eq("status", "active").maybeSingle();
  if (!access) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { data: existing } = await db.from("community_message_reactions").select("message_id").eq("message_id", messageId).eq("member_id", session.memberId).eq("reaction", reaction).maybeSingle();
  const result = existing
    ? await db.from("community_message_reactions").delete().eq("message_id", messageId).eq("member_id", session.memberId).eq("reaction", reaction)
    : await db.from("community_message_reactions").insert({ message_id: messageId, member_id: session.memberId, reaction });
  if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 });
  return NextResponse.json({ ok: true, active: !existing });
}
