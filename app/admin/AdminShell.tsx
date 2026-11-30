"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const adminLinks = [
  { href: "/admin/members", label: "Members", group: "Workspace" },
  { href: "/admin/members/add", label: "Add member", group: "Workspace" },
  { href: "/admin/members/import", label: "Import members", group: "Workspace" },
  { href: "/admin/members/bulk-create", label: "Bulk create", group: "Workspace" },
  { href: "/admin/members/managed-accounts", label: "Managed accounts", group: "Workspace" },
  { href: "/admin/chat", label: "Member chat", group: "Communications" },
  { href: "/admin/community", label: "Community", group: "Communications" },
  { href: "/admin/financial-requests", label: "Financial requests", group: "Operations" },
  { href: "/admin/banks", label: "Payout banks", group: "Operations" },
  { href: "/admin/operations", label: "Commerce & visa", group: "Operations" },
  { href: "/admin/member-fields", label: "Member fields", group: "Settings" },
  { href: "/admin/manage", label: "Organization", group: "Settings" },
] as const;

const groups = ["Workspace", "Communications", "Operations", "Settings"] as const;

export default function AdminShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const chatView = pathname === "/admin/chat";
  const active = (href: string) => pathname === href || (href === "/admin/members" && pathname.startsWith("/admin/members/"));

  return <div className={`admin-shell flex ${chatView ? "h-[100dvh] overflow-hidden" : "min-h-screen"} bg-slate-100 text-slate-900`}>
    {open && <button type="button" aria-label="Close admin navigation" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-sm lg:hidden" />}
    <aside id="admin-navigation" className={`fixed inset-y-0 left-0 z-40 flex w-[18.5rem] flex-col overflow-y-auto border-r border-white/10 bg-slate-950 px-3 py-4 text-slate-300 shadow-2xl transition-transform duration-200 lg:sticky lg:top-0 lg:h-[100dvh] lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="mb-7 flex items-center justify-between px-2"><Link href="/admin/members" className="flex items-center gap-3" onClick={() => setOpen(false)}><span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 text-sm font-black text-white shadow-lg shadow-blue-950/30">M</span><span><span className="block text-sm font-semibold tracking-tight text-white">Membership</span><span className="block text-xs text-slate-500">Operations console</span></span></Link><button type="button" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white lg:hidden" aria-label="Close navigation">×</button></div>
      <nav aria-label="Admin navigation" className="space-y-6">{groups.map((group) => <section key={group}><p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">{group}</p><div className="space-y-1">{adminLinks.filter((link) => link.group === group).map((link) => <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${active(link.href) ? "bg-white text-slate-950 shadow-lg shadow-black/20" : "text-slate-400 hover:bg-white/10 hover:text-white"}`}><AdminIcon label={link.label} active={active(link.href)} />{link.label}</Link>)}</div></section>)}</nav>
      <div className="mt-auto rounded-2xl border border-white/10 bg-white/[0.04] p-4"><p className="text-xs font-semibold text-white">Restricted workspace</p><p className="mt-1 text-xs leading-5 text-slate-500">Member records and financial decisions remain protected by your administrator session.</p></div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur-xl sm:h-16 sm:gap-3 sm:px-6"><button type="button" onClick={() => setOpen(true)} aria-label="Open admin navigation" aria-expanded={open} aria-controls="admin-navigation" className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"><span className="text-lg leading-none">☰</span></button><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-950 sm:text-sm">Administrator workspace</p><p className="hidden text-xs text-slate-500 sm:block">Manage members, communications, and operations</p></div><Link href="/" className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:gap-2 sm:px-3 sm:text-sm">View portal <span aria-hidden="true">↗</span></Link></header>
      <div className="min-h-0 min-w-0 flex-1">{children}</div>
      {!chatView && <footer className="border-t border-slate-200/80 bg-white px-4 py-4 text-center text-xs text-slate-500 sm:px-6">Authorized staff workspace · changes are recorded for administration and member support.</footer>}
    </div>
  </div>;
}

function AdminIcon({ label, active }: { label: string; active: boolean }) {
  const common = `h-4 w-4 shrink-0 ${active ? "text-cyan-600" : "text-slate-500 group-hover:text-cyan-300"}`;
  if (label.includes("chat") || label === "Community") return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 5.5A3.5 3.5 0 0 1 8.5 2h7A3.5 3.5 0 0 1 19 5.5v5a3.5 3.5 0 0 1-3.5 3.5H10L5 19v-5.5A3.5 3.5 0 0 1 2 10V5.5Z" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label.includes("Financial") || label.includes("Payout")) return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M6 3h12l2 4H4l2-4Zm-2 4h16v12H4V7Zm4 4h4" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label.includes("Organization") || label.includes("fields")) return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm0-12v2m0 13v2m8.5-8.5h-2m-13 0h-2m14.5-6.5-1.4 1.4m-9.2 9.2-1.4 1.4m0-12 1.4 1.4m9.2 9.2 1.4 1.4" strokeLinecap="round"/></svg>;
  return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M16 20v-1.5A3.5 3.5 0 0 0 12.5 15h-5A3.5 3.5 0 0 0 4 18.5V20m13-8a3 3 0 1 0 0-6m2 14v-1.5a3.5 3.5 0 0 0-2.5-3.35M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
