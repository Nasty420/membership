import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";
import { notifyCommunityMessage } from "@/lib/push";

const MAX_ATTACHMENT_SIZE = 20 * 1024 * 1024;
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024;
const COMMUNITY_IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const COMPOSER_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "application/pdf", "text/plain", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
const CHAT_PAGE_SIZE = 40;

async function adminProfileUrl(value: string | null | undefined) {
  if (!value || !value.startsWith("member-profiles/")) return value ?? null;
  const { data } = await supabaseAdmin().storage.from("member-profiles").createSignedUrl(value.slice("member-profiles/".length), 60 * 10);
  return data?.signedUrl ?? null;
}

async function adminAttachmentUrls(attachments: any[]) {
  const db = supabaseAdmin();
  return Promise.all((attachments ?? []).map(async (file) => {
    const { data } = await db.storage.from("community-attachments").createSignedUrl(file.storage_path, 60 * 10);
    return { ...file, url: data?.signedUrl ?? null };
  }));
}

async function communityProfileUrl(path: string | null | undefined) {
  if (!path) return null;
  const { data } = await supabaseAdmin().storage.from("community-attachments").createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

async function audit(action: string, adminId: string, details: Record<string, unknown>, ids: { memberId?: string; communityId?: string; messageId?: string } = {}) {
  await supabaseAdmin().from("community_audit_log").insert({ action, admin_id: adminId, member_id: ids.memberId ?? null, community_id: ids.communityId ?? null, message_id: ids.messageId ?? null, details });
}

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const db = supabaseAdmin();
  const communityId = new URL(request.url).searchParams.get("communityId");
  if (!communityId) {
    let senderAccountsQuery = db.from("members").select("id, display_name, first_name, last_name, registration_number, account_source, send_as_enabled, managed_by_admin_id").in("account_source", ["admin_managed", "bulk_import"]).eq("status", "active").order("created_at", { ascending: false }).limit(1000);
    if (admin.role !== "superadmin") senderAccountsQuery = senderAccountsQuery.eq("managed_by_admin_id", admin.adminId);
    const [{ data: communities }, { data: managed }, { data: members }, { data: notificationSettings }, { count: activeDevices }] = await Promise.all([
      db.from("communities").select("*, community_members(count)").order("created_at", { ascending: false }),
      senderAccountsQuery,
      db.from("members").select("id, display_name, first_name, last_name, registration_number, status").eq("status", "active").order("last_name").limit(500),
      db.from("notification_settings").select("community_notifications_enabled, announcement_notifications_enabled").eq("id", true).maybeSingle(),
      db.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("active", true),
    ]);
    const communityRows = await Promise.all((communities ?? []).map(async (community: any) => {
      const { profile_image_path, ...fields } = community;
      return { ...fields, profile_image_url: await communityProfileUrl(profile_image_path) };
    }));
    return NextResponse.json({ communities: communityRows, managedAccounts: managed ?? [], members: members ?? [], role: admin.role, notificationSettings, activeDevices: activeDevices ?? 0 });
  }
  const [{ data: community }, { data: members }, { data: messages }] = await Promise.all([
    db.from("communities").select("*").eq("id", communityId).maybeSingle(),
    db.from("community_members").select("role, status, members(id, display_name, first_name, last_name, profile_photo_url, positions(name))").eq("community_id", communityId).order("joined_at"),
    (() => { const search = new URL(request.url).searchParams; let query = db.from("community_messages").select(`id, community_id, message_text, reply_to_message_id, created_at, updated_at, is_pinned, deleted_at, sender_member_id, members!community_messages_sender_member_id_fkey(id, display_name, first_name, last_name, profile_photo_url, positions(name)), community_message_attachments(id, file_name, mime_type, storage_path, file_size), community_message_reactions(member_id, reaction)`).eq("community_id", communityId).order("created_at", { ascending: false }).limit(CHAT_PAGE_SIZE); if (search.get("view") === "chat") query = query.is("deleted_at", null); const before = search.get("before"); if (before) query = query.lt("created_at", before); return query; })(),
  ]);
  if (!community) return NextResponse.json({ error: "Community not found." }, { status: 404 });
  const replyIds = [...new Set((messages ?? []).map((message: any) => message.reply_to_message_id).filter(Boolean))];
  const { data: replyRows } = replyIds.length ? await db.from("community_messages").select("id, message_text, members!community_messages_sender_member_id_fkey(display_name, first_name, last_name)").eq("community_id", communityId).in("id", replyIds).is("deleted_at", null) : { data: [] };
  const replies = new Map((replyRows ?? []).map((reply: any) => [reply.id, reply]));
  const chatMessages = await Promise.all((messages ?? []).map(async (item: any) => ({ ...item, reply: item.reply_to_message_id ? replies.get(item.reply_to_message_id) ?? null : null, members: item.members ? { ...item.members, profile_photo_url: await adminProfileUrl(item.members.profile_photo_url) } : null, community_message_attachments: await adminAttachmentUrls(item.community_message_attachments) })));
  const chatMembers = await Promise.all((members ?? []).map(async (row: any) => ({ ...row, members: row.members ? { ...row.members, profile_photo_url: await adminProfileUrl(row.members.profile_photo_url) } : null })));
  const { profile_image_path, ...communityFields } = community;
  return NextResponse.json({ community: { ...communityFields, profile_image_url: await communityProfileUrl(profile_image_path) }, members: chatMembers, messages: chatMessages.reverse(), nextBefore: messages?.length === CHAT_PAGE_SIZE ? messages[messages.length - 1].created_at : null });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const form = request.headers.get("content-type")?.includes("multipart/form-data") ? await request.formData().catch(() => null) : null;
  const body = form ? {
    action: form.get("action"), communityId: form.get("communityId"), memberId: form.get("memberId"), message: form.get("message"),
  } : await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const db = supabaseAdmin();
  const action = body.action;
  if (action === "updateNotificationSettings") {
    const values = { community_notifications_enabled: Boolean(body.communityNotificationsEnabled), announcement_notifications_enabled: Boolean(body.announcementNotificationsEnabled), updated_by: admin.adminId };
    const { error } = await db.from("notification_settings").upsert({ id: true, ...values }); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await audit("notification_settings_updated", admin.adminId, values); return NextResponse.json({ ok: true });
  }
  if (action === "createCommunity") {
    const name = String(body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Community name is required." }, { status: 400 });
    const { data, error } = await db.from("communities").insert({ name, description: String(body.description ?? "").trim() || null, settings: body.settings ?? {}, created_by: admin.adminId }).select().single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await audit("community_created", admin.adminId, { name }, { communityId: data.id });
    return NextResponse.json({ ok: true, community: data });
  }
  if (action === "updateCommunity") {
    const id = String(body.communityId ?? "");
    const values = { name: String(body.name ?? "").trim(), description: String(body.description ?? "").trim() || null, status: body.status === "archived" ? "archived" : "active", settings: body.settings ?? {} };
    if (!id || !values.name) return NextResponse.json({ error: "Community name is required." }, { status: 400 });
    const { error } = await db.from("communities").update(values).eq("id", id); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await audit("community_updated", admin.adminId, values, { communityId: id }); return NextResponse.json({ ok: true });
  }
  if (action === "uploadCommunityProfileImage") {
    const communityId = String(body.communityId ?? "");
    const file = form?.get("profileImage");
    if (!communityId || !file || typeof file === "string" || !Object.prototype.hasOwnProperty.call(COMMUNITY_IMAGE_TYPES, file.type)) return NextResponse.json({ error: "Choose a JPG, PNG, WebP, or GIF image." }, { status: 400 });
    if (file.size < 1 || file.size > MAX_PROFILE_IMAGE_SIZE) return NextResponse.json({ error: "Community images must be smaller than 5 MB." }, { status: 400 });
    const { data: existing, error: lookupError } = await db.from("communities").select("profile_image_path").eq("id", communityId).maybeSingle();
    if (lookupError || !existing) return NextResponse.json({ error: "Community not found." }, { status: 404 });
    const storagePath = `${communityId}/profile/${crypto.randomUUID()}.${COMMUNITY_IMAGE_TYPES[file.type]}`;
    const { error: uploadError } = await db.storage.from("community-attachments").upload(storagePath, new Uint8Array(await file.arrayBuffer()), { contentType: file.type, upsert: false });
    if (uploadError) return NextResponse.json({ error: "Unable to upload the community image." }, { status: 500 });
    const { error: updateError } = await db.from("communities").update({ profile_image_path: storagePath }).eq("id", communityId);
    if (updateError) {
      await db.storage.from("community-attachments").remove([storagePath]);
      return NextResponse.json({ error: "Unable to save the community image." }, { status: 500 });
    }
    const oldPath = existing.profile_image_path;
    if (oldPath && oldPath.startsWith(`${communityId}/profile/`)) await db.storage.from("community-attachments").remove([oldPath]);
    await audit("community_profile_image_updated", admin.adminId, { storagePath }, { communityId });
    return NextResponse.json({ ok: true, profileImageUrl: await communityProfileUrl(storagePath) });
  }
  if (action === "setMembership") {
    const communityId = String(body.communityId ?? ""), memberId = String(body.memberId ?? "");
    if (!communityId || !memberId) return NextResponse.json({ error: "Community and member are required." }, { status: 400 });
    if (body.remove) {
      const { error } = await db.from("community_members").update({ status: "removed" }).eq("community_id", communityId).eq("member_id", memberId); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await audit("community_member_removed", admin.adminId, {}, { communityId, memberId });
    } else {
      const status = body.status === "suspended" ? "suspended" : "active";
      const { error } = await db.from("community_members").upsert({ community_id: communityId, member_id: memberId, role: body.role === "moderator" ? "moderator" : "member", status }); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await audit(status === "suspended" ? "community_member_suspended" : "community_member_added_or_restored", admin.adminId, { role: body.role ?? "member", status }, { communityId, memberId });
    }
    return NextResponse.json({ ok: true });
  }
  if (action === "addAllActiveMembers") {
    const communityId = String(body.communityId ?? "");
    if (!communityId) return NextResponse.json({ error: "Community is required." }, { status: 400 });
    const { data: community } = await db.from("communities").select("id").eq("id", communityId).maybeSingle();
    if (!community) return NextResponse.json({ error: "Community not found." }, { status: 404 });
    const { data: activeMembers, error: membersError } = await db.from("members").select("id").eq("status", "active").limit(10000);
    if (membersError) return NextResponse.json({ error: membersError.message }, { status: 500 });
    const memberIds = (activeMembers ?? []).map((member) => member.id);
    for (let index = 0; index < memberIds.length; index += 500) {
      const batch = memberIds.slice(index, index + 500).map((member_id) => ({ community_id: communityId, member_id, role: "member", status: "active" }));
      const { error } = await db.from("community_members").upsert(batch);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await audit("community_all_active_members_added", admin.adminId, { count: memberIds.length }, { communityId });
    return NextResponse.json({ ok: true, added: memberIds.length });
  }
  if (action === "moderateMessage") {
    const messageId = String(body.messageId ?? ""); const operation = body.operation;
    if (!messageId || !["delete", "pin", "unpin"].includes(operation)) return NextResponse.json({ error: "Invalid moderation request." }, { status: 400 });
    const values = operation === "delete" ? { deleted_at: new Date().toISOString(), deleted_by: admin.adminId, deletion_reason: String(body.reason ?? "Moderated by administrator") } : { is_pinned: operation === "pin", pinned_at: operation === "pin" ? new Date().toISOString() : null, pinned_by: operation === "pin" ? admin.adminId : null };
    const { data, error } = await db.from("community_messages").update(values).eq("id", messageId).select("community_id").single(); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await audit(`message_${operation}d`, admin.adminId, operation === "delete" ? { reason: values.deletion_reason } : {}, { communityId: data.community_id, messageId }); return NextResponse.json({ ok: true });
  }
  if (action === "updateMessageTimestamp") {
    const messageId = String(body.messageId ?? "");
    const timestamp = new Date(String(body.createdAt ?? ""));
    if (!messageId || Number.isNaN(timestamp.getTime())) return NextResponse.json({ error: "A valid message time is required." }, { status: 400 });
    if (timestamp.getTime() > Date.now() + 60_000) return NextResponse.json({ error: "A message time cannot be in the future." }, { status: 400 });
    const { data: existing, error: existingError } = await db.from("community_messages").select("community_id, sender_member_id, created_at").eq("id", messageId).maybeSingle();
    if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "Message not found." }, { status: 404 });
    const { error } = await db.from("community_messages").update({ created_at: timestamp.toISOString() }).eq("id", messageId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await audit("message_timestamp_updated", admin.adminId, { previousCreatedAt: existing.created_at, createdAt: timestamp.toISOString() }, { communityId: existing.community_id, memberId: existing.sender_member_id, messageId });
    return NextResponse.json({ ok: true });
  }
  if (action === "sendAs") {
    const communityId = String(body.communityId ?? ""), memberId = String(body.memberId ?? ""), messageText = String(body.message ?? "").trim();
    const replyToMessageId = String((form?.get("replyToMessageId") ?? body.replyToMessageId) ?? "").trim() || null;
    const files = (form?.getAll("attachments") ?? []).filter((value): value is File => value instanceof File && value.size > 0);
    if (!communityId || !memberId || (!messageText && !files.length)) return NextResponse.json({ error: "Choose an account and write a message or attach media." }, { status: 400 });
    if (messageText.length > 4000) return NextResponse.json({ error: "Messages must be 4,000 characters or fewer." }, { status: 400 });
    if (files.length > 5 || files.some((file) => file.size > MAX_ATTACHMENT_SIZE || !COMPOSER_MEDIA_TYPES.has(file.type))) return NextResponse.json({ error: "Use up to five supported files, each no larger than 20 MB." }, { status: 400 });
    if (replyToMessageId) {
      const { data: parent } = await db.from("community_messages").select("id").eq("id", replyToMessageId).eq("community_id", communityId).is("deleted_at", null).maybeSingle();
      if (!parent) return NextResponse.json({ error: "The message you are replying to is unavailable." }, { status: 400 });
    }
    const [{ data: account }, { data: membership }, { data: authorization }] = await Promise.all([
      db.from("members").select("id, account_source, send_as_enabled, managed_by_admin_id, status").eq("id", memberId).maybeSingle(),
      db.from("community_members").select("member_id").eq("community_id", communityId).eq("member_id", memberId).eq("status", "active").maybeSingle(),
      db.from("managed_member_authorizations").select("member_id").eq("admin_id", admin.adminId).eq("member_id", memberId).eq("can_send_as", true).maybeSingle(),
    ]);
    const ownGeneratedMember = account?.managed_by_admin_id === admin.adminId && account?.account_source === "bulk_import";
    const ownManagedAccount = account?.managed_by_admin_id === admin.adminId && account?.account_source === "admin_managed";
    const canSendAs = account?.account_source === "bulk_import"
      ? admin.role === "superadmin" || ownGeneratedMember
      : Boolean(account?.send_as_enabled && (admin.role === "superadmin" || authorization || ownManagedAccount));
    if (!account || account.status !== "active" || !membership || !canSendAs) return NextResponse.json({ error: "You are not authorized to send as this member." }, { status: 403 });
    const { data: message, error } = await db.from("community_messages").insert({ community_id: communityId, sender_member_id: memberId, message_text: messageText || null, reply_to_message_id: replyToMessageId }).select("id").single(); if (error || !message) return NextResponse.json({ error: error?.message ?? "Unable to send the message." }, { status: 500 });
    try {
      const attachments = [] as { message_id: string; file_name: string; mime_type: string; storage_path: string; file_size: number }[];
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${communityId}/${message.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await db.storage.from("community-attachments").upload(storagePath, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        attachments.push({ message_id: message.id, file_name: file.name, mime_type: file.type, storage_path: storagePath, file_size: file.size });
      }
      if (attachments.length) {
        const { error: attachmentError } = await db.from("community_message_attachments").insert(attachments);
        if (attachmentError) throw attachmentError;
      }
    } catch (uploadError: any) {
      await db.from("community_messages").delete().eq("id", message.id);
      return NextResponse.json({ error: uploadError?.message ?? "Unable to upload the media." }, { status: 500 });
    }
    await audit("send_as_message_created", admin.adminId, { attachmentCount: files.length }, { communityId, memberId, messageId: message.id });
    await notifyCommunityMessage({ communityId, messageId: message.id, senderMemberId: memberId, messageText: messageText || "Sent an attachment", replyToMessageId });
    return NextResponse.json({ ok: true, messageId: message.id });
  }
  if (action === "reactAs") {
    const messageId = String(body.messageId ?? ""), memberId = String(body.memberId ?? ""), reaction = String(body.reaction ?? "").trim();
    if (!messageId || !memberId || !reaction || reaction.length > 16) return NextResponse.json({ error: "Choose an account and a valid reaction." }, { status: 400 });
    const [{ data: message }, { data: account }, { data: authorization }] = await Promise.all([
      db.from("community_messages").select("community_id").eq("id", messageId).is("deleted_at", null).maybeSingle(),
      db.from("members").select("id, account_source, send_as_enabled, managed_by_admin_id, status").eq("id", memberId).maybeSingle(),
      db.from("managed_member_authorizations").select("member_id").eq("admin_id", admin.adminId).eq("member_id", memberId).eq("can_send_as", true).maybeSingle(),
    ]);
    const { data: membership } = message ? await db.from("community_members").select("member_id").eq("community_id", message.community_id).eq("member_id", memberId).eq("status", "active").maybeSingle() : { data: null };
    const canSendAs = account?.account_source === "bulk_import" ? admin.role === "superadmin" || account.managed_by_admin_id === admin.adminId : Boolean(account?.send_as_enabled && (admin.role === "superadmin" || authorization || account.managed_by_admin_id === admin.adminId));
    if (!message || !account || account.status !== "active" || !membership || !canSendAs) return NextResponse.json({ error: "You are not authorized to react as this member." }, { status: 403 });
    const { data: existing } = await db.from("community_message_reactions").select("message_id").eq("message_id", messageId).eq("member_id", memberId).eq("reaction", reaction).maybeSingle();
    const result = existing ? await db.from("community_message_reactions").delete().eq("message_id", messageId).eq("member_id", memberId).eq("reaction", reaction) : await db.from("community_message_reactions").insert({ message_id: messageId, member_id: memberId, reaction });
    if (result.error) return NextResponse.json({ error: "Unable to update reaction." }, { status: 500 });
    await audit("send_as_reaction_updated", admin.adminId, { reaction, active: !existing }, { communityId: message.community_id, memberId, messageId });
    return NextResponse.json({ ok: true, active: !existing });
  }
  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
