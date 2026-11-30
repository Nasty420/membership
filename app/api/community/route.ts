import { NextRequest, NextResponse } from "next/server";
import { getMemberSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/server";
import { notifyCommunityMessage } from "@/lib/push";

const PAGE_SIZE = 40;
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm",
  "application/pdf", "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

async function activeMembership(communityId: string, memberId: string) {
  return supabaseAdmin().from("community_members").select("community_id, role, status")
    .eq("community_id", communityId).eq("member_id", memberId).eq("status", "active").maybeSingle();
}

async function attachmentUrls(attachments: any[]) {
  const db = supabaseAdmin();
  return Promise.all((attachments ?? []).map(async (attachment) => {
    const { data } = await db.storage.from("community-attachments").createSignedUrl(attachment.storage_path, 60 * 10);
    return { ...attachment, url: data?.signedUrl ?? null };
  }));
}

async function profileUrl(value: string | null | undefined) {
  if (!value || !value.startsWith("member-profiles/")) return value ?? null;
  const { data } = await supabaseAdmin().storage.from("member-profiles").createSignedUrl(value.slice("member-profiles/".length), 60 * 10);
  return data?.signedUrl ?? null;
}

async function communityImageUrl(path: string | null | undefined) {
  if (!path) return null;
  const { data } = await supabaseAdmin().storage.from("community-attachments").createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

export async function GET(request: NextRequest) {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const db = supabaseAdmin();
  const communityId = new URL(request.url).searchParams.get("communityId");
  if (!communityId) {
    const { data, error } = await db.from("community_members")
      .select("role, communities(id, name, description, profile_image_path, status, updated_at)")
      .eq("member_id", session.memberId).eq("status", "active").eq("communities.status", "active")
      .order("joined_at", { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const communities = await Promise.all((data ?? []).filter((row: any) => row.communities).map(async (row: any) => {
      const { profile_image_path, ...fields } = row.communities;
      return { ...fields, role: row.role, profile_image_url: await communityImageUrl(profile_image_path) };
    }));
    return NextResponse.json({ communities });
  }

  const { data: membership } = await activeMembership(communityId, session.memberId);
  if (!membership) return NextResponse.json({ error: "You do not have access to this community." }, { status: 403 });
  const before = new URL(request.url).searchParams.get("before");
  let query = db.from("community_messages").select(`
    id, community_id, sender_member_id, message_text, reply_to_message_id, is_pinned, created_at, updated_at,
    members!community_messages_sender_member_id_fkey(id, display_name, first_name, last_name, profile_photo_url,
      positions(name)),
    community_message_attachments(id, file_name, mime_type, storage_path, file_size),
    community_message_reactions(member_id, reaction)
  `).eq("community_id", communityId).is("deleted_at", null).order("created_at", { ascending: false }).limit(PAGE_SIZE);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Do not embed the self-referencing reply relationship here. PostgREST's
  // schema cache can reject recursive embeds during migration rollout; this
  // separately scoped lookup is equivalent and never exposes another group.
  const replyIds = [...new Set((data ?? []).map((message: any) => message.reply_to_message_id).filter(Boolean))];
  const { data: replyRows } = replyIds.length
    ? await db.from("community_messages").select(`id, message_text,
        members!community_messages_sender_member_id_fkey(display_name, first_name, last_name)`)
        .eq("community_id", communityId).in("id", replyIds).is("deleted_at", null)
    : { data: [] };
  const repliesById = new Map((replyRows ?? []).map((reply: any) => [reply.id, reply]));
  const messages = await Promise.all((data ?? []).map(async (message: any) => ({
    ...message,
    reply: message.reply_to_message_id ? repliesById.get(message.reply_to_message_id) ?? null : null,
    members: message.members ? { ...message.members, profile_photo_url: await profileUrl(message.members.profile_photo_url) } : null,
    community_message_attachments: await attachmentUrls(message.community_message_attachments),
  })));
  return NextResponse.json({ messages: messages.reverse(), nextBefore: data?.length === PAGE_SIZE ? data[data.length - 1].created_at : null, membership });
}

export async function POST(request: NextRequest) {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const form = await request.formData();
  const communityId = String(form.get("communityId") ?? "");
  const messageText = String(form.get("message") ?? "").trim();
  const replyToMessageId = String(form.get("replyToMessageId") ?? "").trim() || null;
  const files = form.getAll("attachments").filter((value): value is File => value instanceof File && value.size > 0);
  if (!communityId || (!messageText && files.length === 0)) return NextResponse.json({ error: "Write a message or attach a file." }, { status: 400 });
  if (messageText.length > 4000) return NextResponse.json({ error: "Messages must be 4,000 characters or fewer." }, { status: 400 });
  if (files.length > 5 || files.some((file) => file.size > MAX_FILE_SIZE || !ALLOWED_TYPES.has(file.type))) {
    return NextResponse.json({ error: "Use up to five supported files, each no larger than 20 MB." }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { data: membership } = await activeMembership(communityId, session.memberId);
  if (!membership) return NextResponse.json({ error: "You do not have permission to post in this community." }, { status: 403 });
  if (replyToMessageId) {
    const { data: parent } = await db.from("community_messages").select("id").eq("id", replyToMessageId).eq("community_id", communityId).is("deleted_at", null).maybeSingle();
    if (!parent) return NextResponse.json({ error: "The message you are replying to is unavailable." }, { status: 400 });
  }
  const { data: message, error } = await db.from("community_messages").insert({ community_id: communityId, sender_member_id: session.memberId, message_text: messageText || null, reply_to_message_id: replyToMessageId }).select("id").single();
  if (error || !message) return NextResponse.json({ error: error?.message ?? "Unable to send message." }, { status: 500 });
  const attachmentRows: any[] = [];
  try {
    for (const file of files) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${communityId}/${message.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await db.storage.from("community-attachments").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      attachmentRows.push({ message_id: message.id, file_name: file.name, mime_type: file.type, storage_path: path, file_size: file.size });
    }
    if (attachmentRows.length) {
      const { error: attachmentError } = await db.from("community_message_attachments").insert(attachmentRows);
      if (attachmentError) throw attachmentError;
    }
  } catch (uploadError: any) {
    await db.from("community_messages").delete().eq("id", message.id);
    return NextResponse.json({ error: uploadError.message ?? "Unable to upload the attachment." }, { status: 500 });
  }
  await notifyCommunityMessage({ communityId, messageId: message.id, senderMemberId: session.memberId, messageText, replyToMessageId });
  return NextResponse.json({ ok: true, messageId: message.id });
}
