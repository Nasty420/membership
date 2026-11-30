import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase/server";

const configured = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);

const memberName = (member: any) => member?.display_name || `${member?.first_name ?? ""} ${member?.last_name ?? ""}`.trim() || "A member";

export async function notifyCommunityMessage(input: { communityId: string; messageId: string; senderMemberId: string; messageText: string | null; replyToMessageId?: string | null }) {
  if (!configured) return;
  const db = supabaseAdmin();
  const [{ data: settings }, { data: community }, { data: sender }, { data: memberships }] = await Promise.all([
    db.from("notification_settings").select("community_notifications_enabled").eq("id", true).maybeSingle(),
    db.from("communities").select("name").eq("id", input.communityId).maybeSingle(),
    db.from("members").select("display_name, first_name, last_name, profile_photo_url").eq("id", input.senderMemberId).maybeSingle(),
    db.from("community_members").select("member_id").eq("community_id", input.communityId).eq("status", "active").neq("member_id", input.senderMemberId),
  ]);
  if (!settings?.community_notifications_enabled) return;
  const candidateIds = (memberships ?? []).map((row) => row.member_id);
  if (!candidateIds.length) return;
  const [{ data: preferences }, { data: mutes }, { data: subscriptions }, { data: replyParent }] = await Promise.all([
    db.from("member_notification_preferences").select("*").in("member_id", candidateIds),
    db.from("community_notification_mutes").select("member_id").eq("community_id", input.communityId).in("member_id", candidateIds),
    db.from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth").in("member_id", candidateIds).eq("active", true),
    input.replyToMessageId ? db.from("community_messages").select("sender_member_id").eq("id", input.replyToMessageId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const preferenceByMember = new Map((preferences ?? []).map((row) => [row.member_id, row]));
  const muted = new Set((mutes ?? []).map((row) => row.member_id));
  const senderLabel = memberName(sender); const preview = input.messageText?.replace(/\s+/g, " ").trim().slice(0, 140) || "Sent an attachment";
  const destination = `/community?communityId=${encodeURIComponent(input.communityId)}&messageId=${encodeURIComponent(input.messageId)}`;
  const deliveries = candidateIds.flatMap((memberId) => {
    const pref = preferenceByMember.get(memberId);
    if (muted.has(memberId) || pref?.push_enabled === false) return [];
    const type = replyParent?.sender_member_id === memberId ? "reply" : "community_message";
    if ((type === "reply" && pref?.replies === false) || (type === "community_message" && pref?.community_messages === false)) return [];
    return [{ memberId, type, sound: pref?.sound_enabled !== false }];
  });
  if (!deliveries.length) return;
  await db.from("notifications").insert(deliveries.map((item) => ({ member_id: item.memberId, community_id: input.communityId, message_id: input.messageId, notification_type: item.type, title: community?.name || "Community", body: item.type === "reply" ? `${senderLabel} replied to your message: ${preview}` : `${senderLabel}: ${preview}`, data: { destination, sender_name: senderLabel, sender_image: sender?.profile_photo_url ?? null, sound: item.sound } })));
  const deliveryByMember = new Map(deliveries.map((item) => [item.memberId, item]));
  await Promise.all((subscriptions ?? []).map(async (subscription) => {
    const delivery = deliveryByMember.get(subscription.member_id); if (!delivery) return;
    const payload = JSON.stringify({ title: community?.name || "Community", body: delivery.type === "reply" ? `${senderLabel} replied to your message: ${preview}` : `${senderLabel}: ${preview}`, icon: "/icons/icon.svg", badge: "/icons/icon.svg", tag: `community-${input.communityId}`, renotify: false, data: { destination, messageId: input.messageId, sound: delivery.sound } });
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload, { TTL: 60 * 60 });
      await db.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", subscription.id);
    } catch (error: any) {
      if (error?.statusCode === 404 || error?.statusCode === 410) await db.from("push_subscriptions").update({ active: false }).eq("id", subscription.id);
    }
  }));
}
