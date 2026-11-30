"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";

type Community = { id: string; name: string; description: string | null; profile_image_url?: string | null; role: string };
type Message = any;
const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👏"];
const PICKER_EMOJIS = [
  ...Array.from({ length: 80 }, (_, index) => String.fromCodePoint(0x1f600 + index)),
  ...Array.from({ length: 246 }, (_, index) => String.fromCodePoint(0x1f300 + index)),
  ...Array.from({ length: 256 }, (_, index) => String.fromCodePoint(0x1f900 + index)),
];

function memberName(member: any) {
  return member?.display_name || `${member?.first_name ?? ""} ${member?.last_name ?? ""}`.trim() || "Member";
}

export default function CommunityClient({ adminMode = false }: { adminMode?: boolean }) {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selected, setSelected] = useState<Community | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reply, setReply] = useState<Message | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [adminData, setAdminData] = useState<any>({ managedAccounts: [] });
  const [sendAs, setSendAs] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = composer.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${Math.min(node.scrollHeight, 192)}px`;
  }, [text]);

  const loadCommunities = useCallback(async () => {
    const response = await fetch(adminMode ? "/api/admin/community" : "/api/community");
    const json = await response.json();
    if (!response.ok) { setError(json.error || "Unable to load communities."); return; }
    setCommunities((json.communities ?? []).map((item: Community) => ({ ...item, role: item.role ?? "admin" })));
    if (adminMode) setAdminData(json);
  }, [adminMode]);
  const loadMessages = useCallback(async (community: Community, older = false) => {
    const query = new URLSearchParams({ communityId: community.id });
    if (older && before) query.set("before", before);
    if (adminMode) query.set("view", "chat");
    const response = await fetch(`${adminMode ? "/api/admin/community" : "/api/community"}?${query}`);
    const json = await response.json();
    if (!response.ok) { setError(json.error || "Unable to load messages."); return; }
    if (adminMode) setAdminData((current: any) => ({ ...current, currentMembers: json.members ?? [] }));
    setMessages((current) => older ? [...json.messages, ...current] : json.messages);
    setBefore(json.nextBefore ?? null);
  }, [adminMode, before]);

  useEffect(() => { loadCommunities().finally(() => setLoading(false)); }, [loadCommunities]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { if (selected) { setBefore(null); setReply(null); loadMessages(selected); } }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!selected) return;
    // Realtime is a prompt update path; the scoped API remains authoritative
    // and refreshes signed attachment URLs and membership visibility.
    const client = supabaseBrowser();
    const channel = client.channel(`community-${selected.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_messages", filter: `community_id=eq.${selected.id}` }, () => loadMessages(selected))
      .on("postgres_changes", { event: "*", schema: "public", table: "community_message_reactions" }, () => loadMessages(selected))
      .subscribe();
    const fallback = window.setInterval(() => loadMessages(selected), 30000);
    return () => { window.clearInterval(fallback); client.removeChannel(channel); };
  }, [selected, loadMessages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selected || (!text.trim() && !files.length)) return;
    setSending(true); setError(null);
    if (adminMode && !sendAs) { setError("Choose the account to send from."); setSending(false); return; }
    const form = new FormData(); form.set("communityId", selected.id); form.set("message", text); if (reply) form.set("replyToMessageId", reply.id);
    files.forEach((file) => form.append("attachments", file));
    if (adminMode) { form.set("action", "sendAs"); form.set("memberId", sendAs); }
    const response = await fetch(adminMode ? "/api/admin/community" : "/api/community", { method: "POST", body: form });
    const json = await response.json(); setSending(false);
    if (!response.ok) { setError(json.error || "Unable to send message. Please try again."); return; }
    setText(""); setFiles([]); setReply(null); setEmojiOpen(false); if (fileInput.current) fileInput.current.value = ""; loadMessages(selected);
  }
  async function react(messageId: string, reaction: string) {
    const response = await fetch(adminMode ? "/api/admin/community" : "/api/community/reactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(adminMode ? { action: "reactAs", messageId, memberId: sendAs, reaction } : { messageId, reaction }) });
    if (!response.ok) { const json = await response.json(); setError(json.error || "Unable to update reaction."); return; }
    if (selected) loadMessages(selected);
  }

  if (loading) return <main className={`${adminMode ? "h-full" : "min-h-screen"} grid place-items-center text-slate-500`}>Loading community...</main>;
  return <main className={`${adminMode ? "h-full" : "h-[100dvh] sm:h-[calc(100dvh-2.5rem)] sm:my-5"} min-w-0 overflow-hidden bg-slate-100 p-0 sm:p-5 ${adminMode ? "admin-chat" : ""}`}><div className="mx-auto grid h-full min-h-0 min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] overflow-hidden bg-white shadow-2xl shadow-slate-900/5 sm:rounded-3xl sm:border sm:border-slate-200 md:grid-cols-[280px_minmax(0,1fr)]">
    <aside className={`${selected ? "hidden md:flex" : "flex"} min-h-0 flex-col border-r border-slate-200 bg-slate-50`}>
      <div className="border-b border-slate-200 p-4 sm:p-5"><Link href={adminMode ? "/admin/community" : "/dashboard"} className="inline-flex items-center gap-2 rounded-lg px-1 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m14.5 5-7 7 7 7M8 12h10" strokeLinecap="round" strokeLinejoin="round"/></svg>{adminMode ? "Community management" : "Dashboard"}</Link><h1 className="mt-4 text-xl font-bold text-slate-950">{adminMode ? "Member chat" : "Community"}</h1><p className="mt-1 text-sm text-slate-500">{adminMode ? "Open a community conversation" : "Your authorized groups"}</p></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{communities.length === 0 ? <p className="p-4 text-sm text-slate-500">No communities yet.</p> : communities.map((community) => <button key={community.id} onClick={() => { setSelected(community); setSendAs(""); }} className={`mb-1 flex min-w-0 w-full items-center gap-3 rounded-xl px-4 py-3 text-left ${selected?.id === community.id ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}><CommunityAvatar community={community} className="h-10 w-10"/><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{community.name}</span><span className={`mt-1 block line-clamp-2 text-xs ${selected?.id === community.id ? "text-slate-300" : "text-slate-500"}`}>{community.description || "Community chat"}</span></span></button>)}</div>
    </aside>
    <section className={`${selected ? "flex" : "hidden md:flex"} h-full min-h-0 min-w-0 w-full flex-col`}>
      {!selected ? <div className="grid flex-1 place-items-center p-8 text-center"><div><h2 className="text-lg font-semibold">Choose a community</h2><p className="mt-2 text-sm text-slate-500">Select one of your groups to start the conversation.</p></div></div> : <>
        <header className="flex min-w-0 items-center gap-3 border-b border-slate-200 p-4"><button className="md:hidden text-slate-600" onClick={() => setSelected(null)}>←</button><CommunityAvatar community={selected} className="h-10 w-10"/><div className="min-w-0 flex-1"><h2 className="truncate font-semibold text-slate-950">{selected.name}</h2><p className="text-xs text-slate-500">Group conversation</p></div>{adminMode && <label className="max-w-[48%] text-xs text-slate-500">Send as<select value={sendAs} onChange={(event) => setSendAs(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800"><option value="">Choose account</option>{(adminData.managedAccounts ?? []).filter((account: any) => account.account_source === "bulk_import" || account.send_as_enabled).filter((account: any) => adminData.currentMembers?.some((row: any) => row.status === "active" && row.members?.id === account.id)).map((account: any) => <option key={account.id} value={account.id}>{memberName(account)} · {account.registration_number}</option>)}</select></label>}</header>
        <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-slate-50 p-4">{before && <button onClick={() => loadMessages(selected, true)} className="mx-auto block rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700">Load older messages</button>}{messages.length === 0 && <p className="py-12 text-center text-sm text-slate-500">No messages yet. Start the conversation.</p>}{messages.map((message) => <MessageBubble key={message.id} message={message} now={now} onReply={() => setReply(message)} onReact={react} />)}</div>
        <form onSubmit={send} className="min-w-0 w-full max-w-full shrink-0 overflow-hidden border-t border-slate-200 bg-white p-2 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.75rem))] sm:p-3">{reply && <div className="mb-2 flex w-full max-w-full min-w-0 items-start gap-2 overflow-hidden rounded-lg bg-slate-100 px-3 py-2 text-xs"><span className="block min-w-0 max-w-full flex-1 overflow-hidden text-ellipsis [overflow-wrap:anywhere]" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>Replying to <b>{memberName(reply.members)}</b>: {reply.message_text || "Attachment"}</span><button type="button" onClick={() => setReply(null)} aria-label="Cancel reply" className="shrink-0">×</button></div>}{error && <p className="mb-2 text-sm text-red-600">{error}</p>}<div className="grid w-full min-w-0 grid-cols-[2.25rem_2.25rem_minmax(0,1fr)_auto] items-end gap-1.5 sm:gap-2"><button type="button" title="Choose emoji" aria-label="Choose emoji" onClick={() => setEmojiOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg text-lg hover:bg-slate-100">😊</button><button type="button" title="Attach files" aria-label="Attach files" onClick={() => fileInput.current?.click()} className="grid h-9 w-9 place-items-center rounded-lg text-lg hover:bg-slate-100">📎</button><input ref={fileInput} className="hidden" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf,text/plain,.doc,.docx" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))}/><textarea ref={composer} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} placeholder="Write a message..." className="min-w-0 max-h-48 resize-none overflow-y-auto rounded-2xl border border-slate-300 px-3 py-2 text-sm leading-5 focus:border-slate-700 focus:outline-none sm:px-3"/><button disabled={sending || (adminMode && !sendAs)} className="h-9 shrink-0 whitespace-nowrap rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-50 sm:px-4">{sending ? "Sending" : "Send"}</button></div>{files.length > 0 && <p className="mt-2 truncate text-xs text-slate-500">{files.map((file) => file.name).join(", ")}</p>}</form>
        {emojiOpen && <div className="fixed inset-0 z-50 flex items-end bg-slate-950/35" onClick={() => setEmojiOpen(false)}><section className="w-full rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300"/><div className="flex items-center justify-between"><h3 className="font-semibold text-slate-900">Choose an emoji</h3><button type="button" onClick={() => setEmojiOpen(false)} className="text-sm text-slate-600">Close</button></div><div className="mt-3 grid max-h-[45dvh] grid-cols-8 gap-1 overflow-y-auto sm:grid-cols-12">{PICKER_EMOJIS.map((emoji, index) => <button key={`${emoji}-${index}`} type="button" onClick={() => { setText((value) => `${value}${emoji}`); setEmojiOpen(false); }} className="grid aspect-square place-items-center rounded-lg text-xl hover:bg-slate-100">{emoji}</button>)}</div></section></div>}
      </>}
    </section>
  </div></main>;
}

function relativeTime(value: string, now: number) { const seconds = Math.max(0, Math.floor((now - new Date(value).getTime()) / 1000)); if (seconds < 45) return "Just now"; if (seconds < 3600) return `${Math.floor(seconds / 60)}m`; if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`; return `${Math.floor(seconds / 86400)}d`; }
function CommunityAvatar({ community, className }: { community: Community; className: string }) {
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-slate-200 text-slate-600 ${className}`}>
    {community.profile_image_url ? <img src={community.profile_image_url} alt="" className="h-full w-full object-cover" /> : <span aria-hidden="true">👥</span>}
  </span>;
}
function MessageBubble({ message, now, onReply, onReact }: { message: Message; now: number; onReply: () => void; onReact: (id: string, emoji: string) => void }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactionExpanded, setReactionExpanded] = useState(false);
  const [swipe, setSwipe] = useState(0);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const swipeDistance = useRef(0);
  const longPressed = useRef(false);
  const grouped = (message.community_message_reactions ?? []).reduce((all: Record<string, number>, item: any) => ({ ...all, [item.reaction]: (all[item.reaction] ?? 0) + 1 }), {});
  const stopPress = () => { if (pressTimer.current) clearTimeout(pressTimer.current); pressTimer.current = null; };
  const startPress = () => { stopPress(); pressTimer.current = setTimeout(() => { longPressed.current = true; swipeDistance.current = 0; setSwipe(0); setReactionExpanded(false); setPickerOpen(true); navigator.vibrate?.(10); }, 500); };
  const closePicker = () => { setPickerOpen(false); setReactionExpanded(false); };
  const chooseReaction = (emoji: string) => { onReact(message.id, emoji); closePicker(); };
  const finishGesture = () => { const shouldReply = !longPressed.current && swipeDistance.current > 72; stopPress(); pointerStart.current = null; swipeDistance.current = 0; setSwipe(0); if (shouldReply) onReply(); longPressed.current = false; };
  useEffect(() => () => stopPress(), []);
  return <article className="relative flex w-full min-w-0 gap-3 overflow-hidden"><div className="relative z-10 grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-200 text-xs font-bold text-slate-600">{message.members?.profile_photo_url ? <img src={message.members.profile_photo_url} alt="" className="h-full w-full object-cover"/> : memberName(message.members).slice(0, 2).toUpperCase()}</div><div className="relative z-10 min-w-0 max-w-[85%] flex-1" style={{ transform: `translateX(${swipe}px)`, transition: pointerStart.current === null ? "transform 160ms ease-out" : undefined }}><div className="relative"><div onPointerDown={(event) => { if (!event.isPrimary) return; event.currentTarget.setPointerCapture?.(event.pointerId); pointerStart.current = { x: event.clientX, y: event.clientY }; swipeDistance.current = 0; longPressed.current = false; startPress(); }} onPointerMove={(event) => { const start = pointerStart.current; if (!start || longPressed.current) return; const horizontal = event.clientX - start.x; const vertical = event.clientY - start.y; if (Math.abs(vertical) > 12 || horizontal < -12) { stopPress(); return; } const distance = Math.max(0, Math.min(96, horizontal)); if (distance > 12) stopPress(); swipeDistance.current = distance; setSwipe(distance); }} onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); finishGesture(); }} onPointerCancel={finishGesture} onContextMenu={(event) => { event.preventDefault(); stopPress(); longPressed.current = true; setReactionExpanded(false); setPickerOpen(true); }} className="select-none touch-pan-y min-w-0 max-w-full overflow-hidden rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm"><p className="[overflow-wrap:anywhere] text-sm font-semibold text-slate-900">{memberName(message.members)}</p>{message.reply && <div className="mt-2 min-w-0 max-w-full overflow-hidden rounded-lg border-l-2 border-sky-500 bg-sky-50 px-2 py-1 text-xs text-slate-600"><b className="[overflow-wrap:anywhere]">{memberName(message.reply.members)}</b><p className="line-clamp-2 [overflow-wrap:anywhere]">{message.reply.message_text || "Attachment"}</p></div>}{message.message_text && <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-6 text-slate-800">{message.message_text}</p>}{(message.community_message_attachments ?? []).map((file: any) => <Attachment key={file.id} file={file}/>)}</div>{pickerOpen && <div className={`absolute bottom-full left-0 z-20 mb-2 border border-slate-200 bg-white shadow-2xl ${reactionExpanded ? "w-[min(88vw,360px)] rounded-2xl p-3" : "flex items-center gap-1 rounded-full p-2"}`} role="group" aria-label="Choose a reaction">{reactionExpanded ? <><div className="mb-2 flex items-center justify-between gap-3"><span className="text-xs font-semibold text-slate-700">Choose a reaction</span><button type="button" onClick={closePicker} className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100">Close</button></div><div className="grid max-h-60 grid-cols-8 gap-1 overflow-y-auto pr-1 sm:grid-cols-10">{PICKER_EMOJIS.map((emoji, index) => <button key={`${emoji}-${index}`} type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => chooseReaction(emoji)} className="grid aspect-square place-items-center rounded-xl text-xl transition hover:bg-sky-50 hover:scale-110" aria-label={`React ${emoji}`}>{emoji}</button>)}</div></> : <>{QUICK_REACTIONS.map((emoji) => <button key={emoji} type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => chooseReaction(emoji)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-xl transition hover:-translate-y-1 hover:bg-sky-50 hover:shadow-sm" aria-label={`React ${emoji}`}>{emoji}</button>)}<button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => setReactionExpanded(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-200 text-lg font-medium text-slate-600 transition hover:bg-slate-100" aria-label="Choose from all emojis">+</button><button type="button" onClick={closePicker} className="grid h-9 w-7 shrink-0 place-items-center rounded-full text-sm text-slate-400 hover:bg-slate-100" aria-label="Close reactions">×</button></>}</div>}</div><div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500"><time title={new Date(message.created_at).toLocaleString()}>{relativeTime(message.created_at, now)}</time><button className="ml-2 rounded px-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900" onClick={onReply}>Reply</button>{(Object.entries(grouped) as [string, number][]).map(([emoji, count]) => <button key={emoji} onClick={() => onReact(message.id, emoji)} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-100">{emoji} {count}</button>)}</div></div></article>;
}
function Attachment({ file }: { file: any }) {
  if (file.mime_type.startsWith("image/") && file.url) return <img src={file.url} alt={file.file_name} className="mt-3 max-h-72 max-w-full rounded-lg object-cover"/>;
  if (file.mime_type.startsWith("video/") && file.url) return <video src={file.url} controls className="mt-3 max-h-72 max-w-full rounded-lg"/>;
  return <a href={file.url || "#"} target="_blank" className="mt-3 block min-w-0 break-all rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">📄 {file.file_name} · {Math.ceil(file.file_size / 1024)} KB</a>;
}
