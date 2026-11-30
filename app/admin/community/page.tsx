"use client";

import { useEffect, useRef, useState } from "react";

const memberName = (member: any) => member?.display_name || `${member?.first_name ?? ""} ${member?.last_name ?? ""}`.trim() || "Member";
const toDateTimeLocal = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export default function AdminCommunityPage() {
  const [data, setData] = useState<any>({ communities: [], members: [], managedAccounts: [] });
  const [selected, setSelected] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [form, setForm] = useState({ name: "", description: "" });
  const [sendAs, setSendAs] = useState("");
  const [message, setMessage] = useState("");
  const [media, setMedia] = useState<File[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const profileImageInput = useRef<HTMLInputElement>(null);
  const [uploadingProfileImage, setUploadingProfileImage] = useState(false);

  const load = async () => setData(await fetch("/api/admin/community").then((response) => response.json()));
  const selectCommunity = async (community: any) => { setSelected(community); setDetail(await fetch(`/api/admin/community?communityId=${community.id}`).then((response) => response.json())); };
  useEffect(() => { load(); }, []);
  async function action(payload: any) { const response = await fetch("/api/admin/community", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const json = await response.json(); setNotice(response.ok ? (json.added !== undefined ? `${json.added} active members added.` : "Saved.") : json.error || "Unable to save."); if (response.ok) { await load(); if (selected) await selectCommunity(selected); } }
  async function sendAsAccount() {
    if (!detail?.community || !sendAs || (!message.trim() && !media.length)) return;
    const formData = new FormData(); formData.set("action", "sendAs"); formData.set("communityId", detail.community.id); formData.set("memberId", sendAs); formData.set("message", message);
    media.forEach((file) => formData.append("attachments", file));
    const response = await fetch("/api/admin/community", { method: "POST", body: formData }); const json = await response.json();
    setNotice(response.ok ? "Message sent." : json.error || "Unable to send message.");
    if (response.ok) { setMessage(""); setMedia([]); if (mediaInput.current) mediaInput.current.value = ""; await load(); await selectCommunity(selected); }
  }
  async function uploadCommunityProfileImage(file?: File) {
    if (!file || !selected) return;
    setUploadingProfileImage(true);
    try {
      const formData = new FormData();
      formData.set("action", "uploadCommunityProfileImage");
      formData.set("communityId", selected.id);
      formData.set("profileImage", file);
      const response = await fetch("/api/admin/community", { method: "POST", body: formData });
      const json = await response.json();
      setNotice(response.ok ? "Community picture updated." : json.error || "Unable to upload the community picture.");
      if (response.ok) { await load(); await selectCommunity(selected); }
    } catch {
      setNotice("Unable to upload the community picture. Please try again.");
    } finally {
      setUploadingProfileImage(false);
      if (profileImageInput.current) profileImageInput.current.value = "";
    }
  }

  return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
    <header><h1 className="text-2xl font-bold">Community management</h1><p className="mt-1 text-sm text-slate-600">Create communities, manage authorized membership, moderate messages, and send through permitted managed accounts.</p></header>
    {notice && <p className="rounded-lg bg-slate-100 p-3 text-sm">{notice}</p>}
    <section className="flex flex-wrap items-center gap-4 rounded-xl border bg-white p-4 text-sm"><span><b>Active notification devices:</b> {data.activeDevices ?? 0}</span><label><input type="checkbox" checked={data.notificationSettings?.community_notifications_enabled !== false} onChange={(event) => action({ action: "updateNotificationSettings", communityNotificationsEnabled: event.target.checked, announcementNotificationsEnabled: data.notificationSettings?.announcement_notifications_enabled !== false })} className="mr-2"/>Community push enabled</label><label><input type="checkbox" checked={data.notificationSettings?.announcement_notifications_enabled !== false} onChange={(event) => action({ action: "updateNotificationSettings", communityNotificationsEnabled: data.notificationSettings?.community_notifications_enabled !== false, announcementNotificationsEnabled: event.target.checked })} className="mr-2"/>Announcement push enabled</label></section>
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]"><aside className="space-y-4 rounded-xl border bg-white p-4"><h2 className="font-semibold">Communities</h2><div className="space-y-1">{data.communities?.map((community: any) => <button key={community.id} onClick={() => selectCommunity(community)} className={`flex w-full min-w-0 items-center gap-3 rounded-lg p-3 text-left text-sm ${selected?.id === community.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}><CommunityAvatar community={community} className="h-10 w-10"/><span className="min-w-0 flex-1"><b className="block truncate">{community.name}</b><span className="mt-1 block text-xs opacity-70">{community.status}</span></span></button>)}</div><form className="border-t pt-4" onSubmit={(event) => { event.preventDefault(); action({ action: "createCommunity", ...form }); }}><p className="mb-2 text-sm font-semibold">New community</p><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Name" className="mb-2 w-full rounded border p-2 text-sm"/><textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Description" className="mb-2 w-full rounded border p-2 text-sm"/><button className="w-full rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white">Create</button></form></aside>
      <section className="space-y-5">{!detail?.community ? <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Select a community to manage it.</div> : <><section className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><CommunityAvatar community={detail.community} className="h-16 w-16"/><div className="min-w-0"><h2 className="text-lg font-semibold">{detail.community.name}</h2><p className="text-sm text-slate-500">{detail.community.description}</p><input ref={profileImageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => uploadCommunityProfileImage(event.target.files?.[0])}/><button type="button" disabled={uploadingProfileImage} onClick={() => profileImageInput.current?.click()} className="mt-2 rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">{uploadingProfileImage ? "Uploading picture..." : detail.community.profile_image_url ? "Change group picture" : "Add group picture"}</button></div></div><button onClick={() => action({ action: "updateCommunity", communityId: detail.community.id, name: detail.community.name, description: detail.community.description, status: detail.community.status === "active" ? "archived" : "active", settings: detail.community.settings })} className="rounded border px-3 py-2 text-sm">{detail.community.status === "active" ? "Archive" : "Restore"}</button></div></section>
        <section className="grid gap-5 xl:grid-cols-2"><div className="rounded-xl border bg-white p-5"><h3 className="font-semibold">Members</h3><div className="mt-3 flex flex-col gap-2 sm:flex-row"><select className="min-w-0 flex-1 rounded border p-2 text-sm" defaultValue="" onChange={(event) => { if (event.target.value) action({ action: "setMembership", communityId: detail.community.id, memberId: event.target.value }); event.currentTarget.value = ""; }}><option value="">Add an active member</option>{data.members?.map((member: any) => <option key={member.id} value={member.id}>{memberName(member)} · {member.registration_number}</option>)}</select><button type="button" onClick={() => { if (confirm("Add every active member to this community? Existing members will remain assigned.")) action({ action: "addAllActiveMembers", communityId: detail.community.id }); }} className="whitespace-nowrap rounded border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Add all active</button></div><div className="mt-3 max-h-72 space-y-2 overflow-y-auto">{detail.members?.map((row: any) => <div key={row.members.id} className="flex items-center justify-between gap-3 rounded bg-slate-50 p-2 text-sm"><span className="min-w-0 truncate">{memberName(row.members)} <small className="text-slate-500">{row.role}</small></span><button onClick={() => action({ action: "setMembership", communityId: detail.community.id, memberId: row.members.id, remove: true })} className="shrink-0 text-red-700">Remove</button></div>)}</div></div>
          <div className="rounded-xl border bg-white p-5"><h3 className="font-semibold">Admin composer</h3><p className="mt-1 text-xs text-slate-500">Choose an active generated member already assigned to this community. The actual administrator is recorded in the internal audit log.</p><select value={sendAs} onChange={(event) => setSendAs(event.target.value)} className="mt-3 w-full rounded border p-2 text-sm"><option value="">Send as</option>{data.managedAccounts?.filter((account: any) => (account.account_source === "bulk_import" || account.send_as_enabled) && detail.members?.some((row: any) => row.status === "active" && row.members?.id === account.id)).map((account: any) => <option key={account.id} value={account.id}>{memberName(account)} · {account.registration_number}</option>)}</select><textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Message" className="mt-2 w-full rounded border p-2 text-sm" rows={4}/><input ref={mediaInput} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" className="hidden" onChange={(event) => setMedia(Array.from(event.target.files ?? []).slice(0, 5))}/><div className="mt-2 flex flex-wrap items-center gap-2"><button type="button" onClick={() => mediaInput.current?.click()} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">Add images or videos</button>{media.length > 0 && <span className="max-w-full truncate text-xs text-slate-500">{media.map((file) => file.name).join(", ")}</span>}</div><p className="mt-1 text-xs text-slate-500">Up to 5 images or videos; 20 MB each.</p><button disabled={!sendAs || (!message.trim() && !media.length)} onClick={sendAsAccount} className="mt-2 rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Send as selected account</button></div></section>
        <section className="rounded-xl border bg-white p-5"><h3 className="font-semibold">Recent messages</h3><p className="mt-1 text-xs text-slate-500">Message times are shown in your local time and can be corrected here.</p><div className="mt-3 space-y-2">{detail.messages?.map((item: any) => <div key={item.id} className="rounded bg-slate-50 p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-3"><span className="min-w-0 break-words"><b>{memberName(item.members)}</b>: {item.deleted_at ? <i>Deleted</i> : item.message_text}</span><span className="flex shrink-0 gap-3"><button onClick={() => action({ action: "moderateMessage", messageId: item.id, operation: item.is_pinned ? "unpin" : "pin" })}>{item.is_pinned ? "Unpin" : "Pin"}</button>{!item.deleted_at && <button className="text-red-700" onClick={() => action({ action: "moderateMessage", messageId: item.id, operation: "delete" })}>Delete</button>}</span></div><MessageTimeEditor key={`${item.id}-${item.created_at}`} item={item} onSave={(createdAt) => action({ action: "updateMessageTimestamp", messageId: item.id, createdAt })}/></div>)}</div></section></>}</section></div>
  </main>;
}

function MessageTimeEditor({ item, onSave }: { item: any; onSave: (createdAt: string) => void }) {
  const [createdAt, setCreatedAt] = useState(() => toDateTimeLocal(item.created_at));
  return <div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs text-slate-600">Message time<input type="datetime-local" value={createdAt} max={toDateTimeLocal(new Date().toISOString())} onChange={(event) => setCreatedAt(event.target.value)} className="ml-2 rounded border bg-white p-2 text-sm text-slate-900"/></label><button type="button" disabled={!createdAt || createdAt === toDateTimeLocal(item.created_at)} onClick={() => onSave(new Date(createdAt).toISOString())} className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50">Save time</button></div>;
}

function CommunityAvatar({ community, className }: { community: any; className: string }) {
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-slate-200 text-slate-600 ${className}`}>
    {community.profile_image_url ? <img src={community.profile_image_url} alt="" className="h-full w-full object-cover" /> : <span aria-hidden="true">👥</span>}
  </span>;
}
