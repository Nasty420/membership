"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import InvestmentMarketplace from "./InvestmentMarketplace";
import CartItemsSection from "./CartItemsSection";
import TopUpPanel from "./TopUpSection";
import { NotificationSettings } from "@/components/NotificationSettings";
import { whatsappChatUrl } from "@/lib/whatsapp";

type DashboardData = {
  profile: any;
  benefits: any[];
  items: any[];
  documents: any[];
  balance: any;
  transactions: any[];
  announcements: any[];
  membershipHistory: any[];
  visibility: Record<string, boolean>;
  organization: { name: string; logoUrl: string | null };
  support: { email: string | null; phone: string | null; message: string | null };
  accountNotices: { type: string; title: string; body: string; action: (typeof TABS)[number] }[];
};

const TABS = [
  "My Profile",
  "My Benefits",
  "My Items",
  "My Documents",
  "My Membership",
  "My Balance",
  "Investments",
  "Membership Visa",
  "Transactions",
  "Top Up",
  "Donate",
  "Announcements",
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("My Profile");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    fetch("/api/dashboard")
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          router.push("/membership-access");
          return null;
        }
        return res.json();
      })
      .then((json) => {
        if (json?.error) setLoadError(json.error);
        else if (json) setData(json);
      })
      .catch(() => setLoadError("Could not load your dashboard."));
  }, [router]);

  async function handleLogout() {
    try { const registration = await navigator.serviceWorker?.ready; const subscription = await registration?.pushManager.getSubscription(); if (subscription) await fetch("/api/dashboard/notifications", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) }); } catch { /* logout must still work without Push API support */ }
    await fetch("/api/dashboard/logout", { method: "POST" });
    router.push("/membership-access");
  }

  if (loadError) return <CenteredMessage>{loadError}</CenteredMessage>;
  if (!data) return <CenteredMessage>Loading your dashboard...</CenteredMessage>;

  const visibleTabs = TABS.filter((item) => {
    const visibilityKey: Partial<Record<(typeof TABS)[number], string>> = {
      "My Benefits": "benefits",
      "My Items": "items",
      "My Documents": "documents",
      "My Membership": "membership_history",
      "My Balance": "balance",
      Transactions: "transactions",
      Announcements: "announcements",
    };
    const key = visibilityKey[item];
    return !key || data.visibility[key] !== false;
  });

  const tabDescriptions: Partial<Record<(typeof TABS)[number], string>> = {
    "My Profile": "Your membership details, account security, and notification settings.",
    "My Balance": "Review your funds and submit a secure payout request.",
    "My Items": "Manage your official membership items and purchases.",
    Transactions: "Review your account activity and movement history.",
  };

  return (
    <main className="member-portal min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 py-3 backdrop-blur sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-900 text-sm font-bold text-white shadow-sm">{data.organization.logoUrl ? <img src={data.organization.logoUrl} alt="" className="h-full w-full object-cover"/> : data.organization.name.slice(0, 1).toUpperCase()}</div><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-950">{data.organization.name}</p><p className="truncate text-xs text-slate-500">Member portal</p></div></div>
        <div className="flex min-w-0 items-center gap-1 sm:gap-2"><a href="/community" className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 sm:px-3 sm:text-sm">Community</a><button type="button" onClick={() => setMenuOpen(true)} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50 lg:hidden" aria-label="Open profile menu" aria-expanded={menuOpen} aria-controls="dashboard-navigation"><MenuIcon /></button><button onClick={handleLogout} className="hidden rounded-xl px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-900 sm:block">Log out</button></div>
      </header>

      {(data.support?.email || data.support?.phone || data.support?.message) && <div className="border-b border-sky-100 bg-sky-50 px-4 py-3 sm:px-6"><div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 text-sm text-sky-950"><span className="font-semibold">Need help?</span>{data.support.message && <span>{data.support.message}</span>}{data.support.email && <a className="font-medium text-sky-800 underline" href={`mailto:${data.support.email}`}>{data.support.email}</a>}{whatsappChatUrl(data.support.phone) && <a className="inline-flex rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700" href={whatsappChatUrl(data.support.phone)!} target="_blank" rel="noopener noreferrer">WhatsApp for support</a>}</div></div>}

      {data.accountNotices?.length > 0 && <section aria-label="Account actions" className="border-b border-amber-100 bg-amber-50 px-3 py-3 sm:px-6"><div className="mx-auto grid w-full max-w-none gap-2 lg:grid-cols-3">{data.accountNotices.map((notice) => <div key={notice.type} className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-amber-200 bg-white/80 p-3"><div className="min-w-0"><p className="text-sm font-semibold text-amber-950">{notice.title}</p><p className="mt-1 text-xs leading-5 text-amber-900">{notice.body}</p></div><button type="button" onClick={() => setTab(notice.action)} className="shrink-0 rounded-lg bg-amber-900 px-3 py-2 text-xs font-semibold text-white">Review</button></div>)}</div></section>}

      <div className="flex min-w-0">
        {menuOpen && <button type="button" aria-label="Close navigation menu" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" />}
        <nav id="dashboard-navigation" className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white py-4 shadow-xl transition-transform duration-150 ease-out lg:static lg:min-h-[calc(100vh-65px)] lg:w-64 lg:shrink-0 lg:translate-x-0 lg:shadow-none ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 pb-4 lg:hidden"><span className="text-sm font-semibold text-slate-900">Your account</span><button type="button" onClick={() => setMenuOpen(false)} className="rounded-lg px-2 py-1 text-sm text-slate-600">Close</button></div>
          <div className="mx-3 mb-3 mt-1 rounded-2xl bg-slate-900 p-4 text-white"><p className="truncate font-semibold">{data.profile.displayName || `${data.profile.firstName ?? ""} ${data.profile.lastName ?? ""}`.trim()}</p><p className="mt-1 truncate text-xs text-slate-300">{data.profile.registrationNumber || "Active membership"}</p></div><p className="px-5 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Account</p>
          {visibleTabs.map((t) => (
            <button
              key={t}
              onClick={() => { setTab(t); setMenuOpen(false); }}
              className={`mx-2 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                tab === t ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              <NavIcon label={t} />{t}
            </button>
          ))}
          <button onClick={handleLogout} className="mx-2 mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:hidden"><LogoutIcon />Log out</button>
        </nav>

        <section className="min-w-0 flex-1 p-3 sm:p-6 lg:p-8"><div className="mx-auto w-full max-w-none"><div className="portal-section-intro mb-5 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-4 shadow-sm shadow-slate-900/[0.03] sm:mb-6 sm:px-6"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Member workspace</p><h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">{tab}</h1><p className="mt-1 text-sm text-slate-500">{tabDescriptions[tab] ?? "Manage your membership services and account information."}</p></div><span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">Active account</span></div>
          {tab === "My Profile" && <><ProfileSection profile={data.profile} /><div className="mt-6"><AccountSecuritySection /></div><div className="mt-6"><NotificationSettings /></div></>}
          {tab === "My Benefits" && <BenefitsSection benefits={data.benefits} />}
          {tab === "My Items" && <><MembershipItemsSummary items={data.items} documents={data.documents} /><CartItemsSection ownedProductIds={data.items.map((item: any) => item.catalog_product_id).filter(Boolean)} /></>}
          {tab === "My Documents" && <DocumentsSection documents={data.documents} />}
          {tab === "My Membership" && (
            <MembershipSection profile={data.profile} history={data.membershipHistory} />
          )}
          {tab === "My Balance" && <BalanceSection balance={data.balance} onViewItems={() => setTab("My Items")} />}
          {tab === "Investments" && <InvestmentMarketplace />}
          {tab === "Membership Visa" && <VisaSection />}
          {tab === "Transactions" && <TransactionsSection transactions={data.transactions} />}
          {tab === "Top Up" && <TopUpPanel />}
          {tab === "Donate" && <DonateSection />}
          {tab === "Announcements" && <AnnouncementsSection announcements={data.announcements} />}
        </div></section>
      </div>
    </main>
  );
}

function MenuIcon() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round"/></svg>; }
function LogoutIcon() { return <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M21 3v18" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
function NavIcon({ label }: { label: string }) {
  const props = { viewBox: "0 0 24 24", className: "h-5 w-5 shrink-0", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": true as const };
  if (label === "My Profile") return <svg {...props}><circle cx="12" cy="8" r="3.25"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0" strokeLinecap="round"/></svg>;
  if (label === "My Benefits") return <svg {...props}><path d="M12 3 14.8 8.7 21 9.6l-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" strokeLinejoin="round"/></svg>;
  if (label === "My Items") return <svg {...props}><path d="m4 8 8-4 8 4-8 4-8-4Zm0 4 8 4 8-4M4 16l8 4 8-4" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label === "My Documents") return <svg {...props}><path d="M7 3h7l4 4v14H7V3Z" strokeLinejoin="round"/><path d="M14 3v5h4M10 13h5m-5 4h5" strokeLinecap="round"/></svg>;
  if (label === "My Membership") return <svg {...props}><path d="M6 4h12v16l-6-3-6 3V4Z" strokeLinejoin="round"/><path d="m9.5 10 1.5 1.5 3.5-3.5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label === "My Balance") return <svg {...props}><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M16 12h2" strokeLinecap="round"/></svg>;
  if (label === "Investments") return <svg {...props}><path d="M4 19V9m5 10V5m5 14v-7m5 7V3" strokeLinecap="round"/><path d="m4 7 5-3 5 5 6-5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label === "Membership Visa") return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="2"/><path d="M8 17c.8-2 2.1-3 4-3s3.2 1 4 3" strokeLinecap="round"/></svg>;
  if (label === "Transactions") return <svg {...props}><path d="M7 7h11m0 0-3-3m3 3-3 3M17 17H6m0 0 3-3m-3 3 3 3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (label === "Top Up") return <svg {...props}><circle cx="12" cy="12" r="8"/><path d="M12 8v8m-4-4h8" strokeLinecap="round"/></svg>;
  if (label === "Donate") return <svg {...props}><path d="M12 20s-7-4.3-7-9.2C5 8.7 6.5 7 8.6 7c1.4 0 2.6.8 3.4 1.9C12.8 7.8 14 7 15.4 7 17.5 7 19 8.7 19 10.8 19 15.7 12 20 12 20Z" strokeLinejoin="round"/></svg>;
  return <svg {...props}><path d="M12 3v10m0 4v.01M5 21h14L12 3 5 21Z" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function CenteredMessage({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen flex items-center justify-center text-slate-600">{children}</main>;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6">
      <h2 className="text-base font-semibold text-slate-900 mb-4">{title}</h2>
      {children}
    </div>
  );
}

function ProfileSection({ profile }: { profile: any }) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  useEffect(() => { fetch("/api/dashboard/profile-photo").then((response) => response.json()).then((json) => setPhotoUrl(json.url ?? null)).catch(() => null); }, []);
  async function uploadPhoto(file?: File) {
    if (!file) return; const form = new FormData(); form.set("file", file); const response = await fetch("/api/dashboard/profile-photo", { method: "POST", body: form }); const json = await response.json(); if (!response.ok) { setPhotoMessage(json.error || "Unable to upload profile photo."); return; } setPhotoUrl(json.url ?? null); setPhotoMessage("Profile photo updated.");
  }
  async function removePhoto() { const response = await fetch("/api/dashboard/profile-photo", { method: "DELETE" }); const json = await response.json(); if (!response.ok) { setPhotoMessage(json.error || "Unable to remove profile photo."); return; } setPhotoUrl(null); setPhotoMessage("Profile photo removed."); }
  return (
    <Card title="My Profile">
      <div className="mb-5 flex items-center gap-4"><div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-200 text-lg font-bold text-slate-600">{photoUrl ? <img src={photoUrl} alt="Your profile" className="h-full w-full object-cover"/> : (profile.displayName || profile.firstName || "M").slice(0, 1).toUpperCase()}</div><div><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadPhoto(event.target.files?.[0])} className="hidden"/></label>{photoUrl && <button type="button" onClick={removePhoto} className="ml-3 text-sm text-red-700">Remove</button>}{photoMessage && <p className="mt-2 text-xs text-slate-500">{photoMessage}</p>}</div></div>
      <dl className="grid grid-cols-2 gap-y-3 text-sm">
        <dt className="text-slate-500">Name</dt>
        <dd className="text-slate-900">{profile.displayName || `${profile.firstName} ${profile.lastName}`}</dd>
        {profile.registrationNumber && (
          <>
            <dt className="text-slate-500">Registration Number</dt>
            <dd className="text-slate-900">{profile.registrationNumber}</dd>
          </>
        )}
        {profile.membershipLevel && (
          <>
            <dt className="text-slate-500">Membership Level</dt>
            <dd className="text-slate-900">{profile.membershipLevel.name}</dd>
          </>
        )}
        {profile.position && (
          <>
            <dt className="text-slate-500">Position</dt>
            <dd className="text-slate-900">{profile.position.name}</dd>
          </>
        )}
        {profile.branch && (
          <>
            <dt className="text-slate-500">Branch/Chapter</dt>
            <dd className="text-slate-900">{profile.branch.name}</dd>
          </>
        )}
        {profile.joinDate && (
          <>
            <dt className="text-slate-500">Join Date</dt>
            <dd className="text-slate-900">{profile.joinDate}</dd>
          </>
        )}
        <dt className="text-slate-500">Status</dt>
        <dd className="text-slate-900 capitalize">{profile.status}</dd>
        {profile.customFields?.map((f: any) => (
          <React.Fragment key={f.label}>
            <dt className="text-slate-500">{f.label}</dt>
            <dd className="text-slate-900">{f.value ?? "â€”"}</dd>
          </React.Fragment>
        ))}
      </dl>
    </Card>
  );
}

function AccountSecuritySection() {
  const [status, setStatus] = useState<{ passwordSet: boolean; pinSet: boolean } | null>(null);
  const [mode, setMode] = useState<"password" | "pin">("password");
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentCredential, setCurrentCredential] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { fetch("/api/dashboard/security").then((res) => res.json()).then((json) => { if (!json.error) setStatus(json); }).catch(() => null); }, []);
  const needsCurrent = Boolean(status?.passwordSet || status?.pinSet);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage(null);
    if (value !== confirm) { setMessage("The confirmation does not match."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/dashboard/security", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: mode, value, currentCredential }) });
      const json = await response.json();
      if (!response.ok) { setMessage(json.error || "Could not save your security setting."); return; }
      setStatus((old) => ({ passwordSet: mode === "password" ? true : Boolean(old?.passwordSet), pinSet: mode === "pin" ? true : Boolean(old?.pinSet) }));
      setValue(""); setConfirm(""); setCurrentCredential(""); setMessage(json.message || "Security setting saved.");
    } catch { setMessage("Could not save your security setting."); } finally { setSaving(false); }
  }
  return <Card title="Account security"><p className="text-sm leading-6 text-slate-600">This security setting belongs only to this membership account. A password or PIN saved by another member does not protect, replace, or affect yours.</p><div className="mt-4 flex gap-2 text-xs font-semibold"><span className={`rounded-full px-3 py-1 ${status?.passwordSet ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>Password {status?.passwordSet ? "set for this account" : "not set for this account"}</span><span className={`rounded-full px-3 py-1 ${status?.pinSet ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>PIN {status?.pinSet ? "set for this account" : "not set for this account"}</span></div><form onSubmit={save} className="mt-5 space-y-3"><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setMode("password")} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === "password" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700"}`}>{status?.passwordSet ? "Change password" : "Set password"}</button><button type="button" onClick={() => setMode("pin")} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === "pin" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700"}`}>{status?.pinSet ? "Change PIN" : "Set PIN"}</button></div>{needsCurrent && <FormInput label="Current password or PIN for this account" value={currentCredential} onChange={setCurrentCredential} type="password" />}<FormInput label={mode === "password" ? "New password (8+ characters)" : "New PIN (4â€“8 digits)"} value={value} onChange={setValue} type="password" /><FormInput label={`Confirm new ${mode === "password" ? "password" : "PIN"}`} value={confirm} onChange={setConfirm} type="password" />{message && <p className={`text-sm ${message.includes("saved") ? "text-emerald-700" : "text-red-600"}`}>{message}</p>}<button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving..." : `Save ${mode === "password" ? "password" : "PIN"}`}</button></form></Card>;
}

function BenefitsSection({ benefits }: { benefits: any[] }) {
  return (
    <Card title="My Benefits">
      {benefits.length === 0 ? (
        <EmptyState text="No benefits assigned yet." />
      ) : (
        <ul className="space-y-2">
          {benefits.map((b) => (
            <li key={b.id} className="text-sm text-slate-800">
              <span className="font-medium">{b.benefits?.name}</span>
              {b.benefits?.description && <span className="text-slate-500"> â€” {b.benefits.description}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MembershipItemsSummary({ items, documents }: { items: any[]; documents: any[] }) {
  const [required, setRequired] = useState<any[]>([]);
  useEffect(() => { fetch("/api/dashboard/commerce").then((response) => response.json()).then((json) => setRequired((json.products ?? []).filter((product: any) => product.is_required_membership_item))).catch(() => setRequired([])); }, []);
  const acquired = new Set(items.filter((item) => item.status === "active").map((item) => item.catalog_product_id).filter(Boolean));
  return <div id="membership-items" className="mb-6 space-y-6"><Card title="Required membership items">{required.length === 0 ? <p className="text-sm text-slate-500">There are no required membership items for your current membership level.</p> : <div className="grid gap-3 sm:grid-cols-2">{required.map((product) => <div key={product.id} className={`rounded-xl border p-4 ${acquired.has(product.id) ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}><p className="font-semibold text-slate-900">{product.name}</p><p className={`mt-1 text-xs font-bold uppercase tracking-wide ${acquired.has(product.id) ? "text-emerald-700" : "text-amber-800"}`}>{acquired.has(product.id) ? "Acquired" : "Required"}</p>{product.description && <p className="mt-2 text-sm text-slate-600">{product.description}</p>}</div>)}</div>}</Card><Card title="Membership documents">{documents.length === 0 ? <p className="text-sm text-slate-500">Your administrator can assign certificates, membership cards, and other private documents here.</p> : <div className="grid gap-3 sm:grid-cols-2">{documents.map((document) => <MembershipDocumentCard key={document.id} document={document}/>)}</div>}</Card></div>;
}

function MembershipDocumentCard({ document }: { document: any }) {
  const [url, setUrl] = useState<string | null>(null);
  const isImage = /\.(png|jpe?g|webp|gif)$/i.test(document.storage_path ?? document.title ?? "");
  useEffect(() => { if (!isImage) return; fetch(`/api/dashboard/documents/${document.id}/download`).then((response) => response.json()).then((json) => setUrl(json.url ?? null)); }, [document.id, isImage]);
  async function open() { const response = await fetch(`/api/dashboard/documents/${document.id}/download`); const json = await response.json(); if (json.url) window.open(json.url, "_blank"); }
  return <div className="overflow-hidden rounded-xl border border-sky-100 bg-sky-50">{isImage && (url ? <img src={url} alt={document.title} className="h-44 w-full object-cover"/> : <div className="h-44 animate-pulse bg-sky-100"/>)}<div className="p-4"><p className="font-semibold text-slate-900">{document.title}</p><p className="mt-1 text-xs text-slate-500">Assigned {new Date(document.uploaded_at).toLocaleDateString()}</p>{!isImage && <button type="button" onClick={open} className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white">Open document</button>}</div></div>;
}

function ItemsSection({ items }: { items: any[] }) {
  const [commerce, setCommerce] = useState<{ products: any[]; orders: any[]; methods: any[] }>({ products: [], orders: [], methods: [] }); const [message, setMessage] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null); const [paymentCategory, setPaymentCategory] = useState<"crypto" | "bank" | null>(null); const [selectedMethod, setSelectedMethod] = useState<any | null>(null); const [paymentOrderId, setPaymentOrderId] = useState(""); const [paymentMethodId, setPaymentMethodId] = useState(""); const [reference, setReference] = useState(""); const [receipt, setReceipt] = useState<File | null>(null);
  const load = () => fetch("/api/dashboard/commerce").then((response) => response.json()).then((json) => { if (!json.error) setCommerce(json); });
  useEffect(() => { load(); }, []);
  async function order(productId: string) { const product = commerce.products.find((item) => item.id === productId); if (product) { setSelectedProduct(product); setPaymentCategory(null); setSelectedMethod(null); } }
  async function submitPayment(event: React.FormEvent) { event.preventDefault(); if (!receipt) return setMessage("Choose your payment receipt."); const form = new FormData(); form.set("orderId", paymentOrderId); form.set("paymentMethodId", paymentMethodId); form.set("reference", reference); form.set("receipt", receipt); const response = await fetch("/api/dashboard/commerce", { method: "POST", body: form }); const json = await response.json(); setMessage(response.ok ? "Payment submitted for administrator review." : json.error); if (response.ok) { setPaymentOrderId(""); setPaymentMethodId(""); setReference(""); setReceipt(null); load(); } }
  const ownedProductIds = new Set(items.map((item) => item.catalog_product_id).filter(Boolean));
  const paymentMethods = commerce.methods.filter((method) => paymentCategory === "crypto" ? method.method_type === "crypto" : method.method_type === "bank_transfer");
  if (selectedProduct) return <PurchasePaymentFlow product={selectedProduct} methods={commerce.methods} onClose={() => setSelectedProduct(null)} onComplete={(text) => { setMessage(text); setSelectedProduct(null); load(); }} />;
  return <div className="space-y-6"><Card title="My Items"><p className="mb-4 text-sm text-slate-500">Owned and chapter-issued items are verified here. Available official items can be ordered below.</p><div className="grid gap-4 sm:grid-cols-2">{items.length === 0 ? <EmptyState text="No items have been assigned yet." /> : items.map((item) => <div key={item.id} className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">{item.image_url && <img src={item.image_url} alt="" className="mb-3 h-28 w-full rounded-lg object-cover" />}<p className="font-semibold text-slate-900">{item.name}</p><p className="mt-1 text-xs font-bold uppercase tracking-wide text-emerald-700">Owned Â· {item.acquisition_source?.replace(/_/g, " ") ?? "assigned"}</p>{item.description && <p className="mt-2 text-sm text-slate-600">{item.description}</p>}{item.received_at && <p className="mt-2 text-xs text-slate-500">Physically received {item.received_at}</p>}</div>)}</div></Card><Card title="Available official items"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{commerce.products.map((product) => <article key={product.id} className={`overflow-hidden rounded-xl border p-4 ${ownedProductIds.has(product.id) ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}>{product.image_url && <img src={product.image_url} alt={product.name} className="mb-3 h-32 w-full rounded-lg object-cover" />}<p className="font-semibold text-slate-900">{product.name}</p><p className="mt-1 text-sm text-slate-600">{product.description}</p><p className="mt-3 font-semibold text-slate-900">${Number(product.price).toFixed(2)}</p><p className="mt-1 text-xs text-slate-500">{product.available_quantity === null ? "Available" : `${product.available_quantity} available`}</p>{ownedProductIds.has(product.id) ? <p className="mt-3 text-sm font-bold text-emerald-700">Owned</p> : <button onClick={() => order(product.id)} className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white">Purchase now</button>}</article>)}{commerce.products.length === 0 && <EmptyState text="No purchasable items are available for your membership level." />}</div></Card>{commerce.orders.length > 0 && <Card title="Orders and payment"><div className="space-y-3">{commerce.orders.map((order) => <div key={order.id} className="rounded-lg border border-slate-200 p-3 text-sm"><span className="font-medium">{order.catalog_products?.name}</span><span className="ml-2 capitalize text-slate-500">{order.status.replace(/_/g, " ")}</span><span className="ml-2 font-medium">${(Number(order.unit_price) * order.quantity).toFixed(2)}</span></div>)}</div><form onSubmit={submitPayment} className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2"><select value={paymentOrderId} onChange={(event) => setPaymentOrderId(event.target.value)} required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select pending order</option>{commerce.orders.filter((order) => order.status === "pending_payment").map((order) => <option key={order.id} value={order.id}>{order.catalog_products?.name}</option>)}</select><select value={paymentMethodId} onChange={(event) => setPaymentMethodId(event.target.value)} required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select payment method</option>{commerce.methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select><input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Payment reference" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input type="file" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} required className="text-sm"/><button className="w-fit rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white">Submit payment proof</button></form></Card>}{message && <p className="text-sm text-slate-700">{message}</p>}</div>;
}

function PurchasePaymentFlow({ product, methods, onClose, onComplete }: { product: any; methods: any[]; onClose: () => void; onComplete: (message: string) => void }) {
  const [category, setCategory] = useState<"crypto" | "bank" | null>(null);
  const [method, setMethod] = useState<any | null>(null);
  const [orderId, setOrderId] = useState("");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const available = methods.filter((item) => category === "crypto" ? item.method_type === "crypto" : item.method_type === "bank_transfer");
  const hasCrypto = methods.some((item) => item.method_type === "crypto");
  const hasBank = methods.some((item) => item.method_type === "bank_transfer");

  async function prepareProof() {
    if (!method) return;
    setSaving(true);
    const response = await fetch("/api/dashboard/commerce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "createOrder", productId: product.id, quantity: 1 }) });
    const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not prepare this order.");
    setOrderId(json.order.id);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!receipt || !method || !orderId) return setMessage("Add your payment reference and proof.");
    setSaving(true);
    const form = new FormData(); form.set("orderId", orderId); form.set("paymentMethodId", method.id); form.set("reference", reference); form.set("receipt", receipt);
    const response = await fetch("/api/dashboard/commerce", { method: "POST", body: form }); const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not submit payment proof.");
    onComplete("Payment proof submitted for administrator review.");
  }

  return <div className="space-y-6"><Card title={`Purchase ${product.name}`}><div className="flex items-start justify-between gap-4"><p className="text-sm text-slate-600">Total: <strong className="text-slate-900">${Number(product.price).toFixed(2)}</strong>. Select a payment category, then the account or cryptocurrency you will use.</p><button type="button" onClick={onClose} className="shrink-0 text-sm text-slate-500">Cancel</button></div>{!category ? <div className="mt-5 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => setCategory("crypto")} disabled={!hasCrypto} className="rounded-xl border border-slate-200 p-4 text-left hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50"><span className="block font-semibold text-slate-900">Cryptocurrency</span><span className="mt-1 block text-sm text-slate-500">View Bitcoin and other crypto payment options.</span></button><button type="button" onClick={() => setCategory("bank")} disabled={!hasBank} className="rounded-xl border border-slate-200 p-4 text-left hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50"><span className="block font-semibold text-slate-900">Bank payment</span><span className="mt-1 block text-sm text-slate-500">View active bank payment accounts.</span></button></div> : !method ? <div className="mt-5"><button type="button" onClick={() => setCategory(null)} className="text-sm font-medium text-sky-700">â† Payment categories</button><div className="mt-3 grid gap-3 sm:grid-cols-2">{available.map((item) => <button key={item.id} type="button" onClick={() => setMethod(item)} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-sky-400">{item.crypto_logo_url && <img src={item.crypto_logo_url} alt="" className="h-10 w-10 rounded object-contain"/>}<span><span className="block font-semibold text-slate-900">{item.name}</span>{item.crypto_network && <span className="block text-xs text-slate-500">{item.crypto_network}</span>}</span></button>)}</div></div> : !orderId ? <div className="mt-5"><button type="button" onClick={() => setMethod(null)} className="text-sm font-medium text-sky-700">â† Choose another method</button><PaymentDetails method={method}/><button type="button" disabled={saving} onClick={prepareProof} className="mt-5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white">{saving ? "Preparing..." : "I have paid â€” submit proof"}</button></div> : <form onSubmit={submit} className="mt-5"><PaymentDetails method={method}/><div className="mt-4 grid gap-3 sm:grid-cols-2"><input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Payment or transaction reference" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} required className="text-sm"/></div><button disabled={saving} className="mt-4 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white">{saving ? "Submitting..." : "Submit payment proof"}</button></form>}{message && <p className="mt-4 text-sm text-red-700">{message}</p>}</Card></div>;
}

function PaymentDetails({ method }: { method: any }) {
  return <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm text-slate-700"><div className="flex items-center gap-3">{method.crypto_logo_url && <img src={method.crypto_logo_url} alt="" className="h-10 w-10 rounded object-contain"/>}<div><p className="font-semibold text-slate-900">{method.name}</p>{method.crypto_network && <p className="text-xs text-slate-500">Network: {method.crypto_network}</p>}</div></div>{method.instructions && <p className="mt-3 whitespace-pre-wrap">{method.instructions}</p>}{method.payment_details && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white p-3 font-medium text-slate-900">{method.payment_details}</p>}{method.crypto_address && <p className="mt-3 break-all rounded-lg bg-white p-3 font-mono text-xs text-slate-900">{method.crypto_address}</p>}{method.payment_qr_code_url && <img src={method.payment_qr_code_url} alt={`Payment QR code for ${method.name}`} className="mt-3 h-40 w-40 rounded-lg bg-white object-contain p-2"/>}</div>;
}

function InvestmentsSection() {
  const [data, setData] = useState<{ opportunities: any[]; portfolio: any[]; availableBalance: number }>({ opportunities: [], portfolio: [], availableBalance: 0 }); const [amounts, setAmounts] = useState<Record<string, string>>({}); const [message, setMessage] = useState<string | null>(null);
  const load = () => fetch("/api/dashboard/investments").then((response) => response.json()).then((json) => { if (!json.error) setData(json); else setMessage(json.error); }); useEffect(() => { load(); }, []);
  async function invest(opportunityId: string) { const response = await fetch("/api/dashboard/investments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ opportunityId, amount: Number(amounts[opportunityId]) }) }); const json = await response.json(); setMessage(response.ok ? "Investment recorded. Review your portfolio below." : json.error); if (response.ok) { setAmounts((value) => ({ ...value, [opportunityId]: "" })); load(); } }
  return <div className="space-y-6"><Card title="Investment marketplace"><p className="mb-4 text-sm text-slate-500">Available balance: <strong>${data.availableBalance.toFixed(2)}</strong>. Projected returns are estimates only and are not guaranteed. Investment values may rise or fall, and investors may lose some or all of their investment.</p><div className="grid gap-5 md:grid-cols-2">{data.opportunities.map((opportunity) => <article key={opportunity.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">{opportunity.cover_image_url && <img src={opportunity.cover_image_url} alt={opportunity.name} className="h-36 w-full object-cover"/>}<div className="p-4"><div className="flex items-center gap-3">{opportunity.company_logo_url && <img src={opportunity.company_logo_url} alt="" className="h-9 w-9 rounded object-contain"/>}<div><p className="text-xs font-bold uppercase text-sky-700">{opportunity.investment_categories?.name ?? "Investment"} Â· {opportunity.risk_level} risk</p>{opportunity.company_name && <p className="text-xs text-slate-500">{opportunity.company_name}</p>}</div></div><h3 className="mt-2 font-semibold text-slate-900">{opportunity.name}</h3><p className="mt-2 text-sm text-slate-600">{opportunity.description}</p><dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600"><div><dt>Minimum</dt><dd className="font-semibold text-slate-900">${Number(opportunity.minimum_investment).toFixed(2)}</dd></div><div><dt>Duration</dt><dd className="font-semibold text-slate-900">{opportunity.duration_months ?? "â€”"} months</dd></div><div><dt>Projection</dt><dd className="font-semibold text-slate-900">{opportunity.projected_return_text ?? "See terms"}</dd></div><div><dt>Location</dt><dd className="font-semibold text-slate-900">{opportunity.location ?? "â€”"}</dd></div></dl><div className="mt-4 flex gap-2"><input type="number" min={opportunity.minimum_investment} step="0.01" value={amounts[opportunity.id] ?? ""} onChange={(event) => setAmounts((value) => ({ ...value, [opportunity.id]: event.target.value }))} placeholder="Amount" className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm"/><button onClick={() => invest(opportunity.id)} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white">Invest now</button></div></div></article>)}{data.opportunities.length === 0 && <EmptyState text="No investment opportunities are currently open." />}</div></Card><Card title="My investments"><div className="space-y-3">{data.portfolio.length === 0 ? <EmptyState text="You have not made an investment yet." /> : data.portfolio.map((investment) => <div key={investment.id} className="rounded-lg border border-slate-200 p-4 text-sm"><p className="font-semibold text-slate-900">{investment.investment_opportunities?.name}</p><p className="mt-1 text-slate-600">Invested ${Number(investment.amount).toFixed(2)} Â· <span className="capitalize">{investment.status}</span></p><p className="mt-1 text-slate-500">Projected value: {investment.projected_value ? `$${Number(investment.projected_value).toFixed(2)}` : "Not stated"} Â· Maturity: {investment.maturity_date ?? "Not stated"}</p></div>)}</div></Card>{message && <p className="text-sm text-slate-700">{message}</p>}</div>;
}

function VisaSection() {
  const [data, setData] = useState<{ destinations: any[]; applications: any[] }>({ destinations: [], applications: [] }); const [form, setForm] = useState({ destinationId: "", purposeOfTravel: "", intendedTravelDate: "", expectedDurationDays: "", passportInformation: "", supportingInformation: "" }); const [message, setMessage] = useState<string | null>(null);
  const load = () => fetch("/api/dashboard/visa").then((response) => response.json()).then((json) => { if (!json.error) setData(json); else setMessage(json.error); }); useEffect(() => { load(); }, []);
  async function submit(event: React.FormEvent) { event.preventDefault(); const response = await fetch("/api/dashboard/visa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "submit", ...form }) }); const json = await response.json(); setMessage(response.ok ? "Application submitted. You can add documents below when requested." : json.error); if (response.ok) { setForm({ destinationId: "", purposeOfTravel: "", intendedTravelDate: "", expectedDurationDays: "", passportInformation: "", supportingInformation: "" }); load(); } }
  return <div className="space-y-6"><Card title="Apply for your membership visa"><p className="mb-4 text-sm text-slate-600">The organization provides travel or visa assistance where applicable. Final visa decisions are made only by the relevant government or immigration authority.</p><form onSubmit={submit} className="grid gap-3 sm:grid-cols-2"><select value={form.destinationId} onChange={(event) => setForm({ ...form, destinationId: event.target.value })} required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select destination</option>{data.destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.country_name} ({destination.country_code})</option>)}</select><input value={form.purposeOfTravel} onChange={(event) => setForm({ ...form, purposeOfTravel: event.target.value })} placeholder="Purpose of travel" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input type="date" value={form.intendedTravelDate} onChange={(event) => setForm({ ...form, intendedTravelDate: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input type="number" min="1" value={form.expectedDurationDays} onChange={(event) => setForm({ ...form, expectedDurationDays: event.target.value })} placeholder="Expected duration in days" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><textarea value={form.passportInformation} onChange={(event) => setForm({ ...form, passportInformation: event.target.value })} placeholder="Passport information" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><textarea value={form.supportingInformation} onChange={(event) => setForm({ ...form, supportingInformation: event.target.value })} placeholder="Supporting information" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><button className="w-fit rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Submit application</button></form></Card><Card title="My applications"><div className="space-y-3">{data.applications.length === 0 ? <EmptyState text="No visa applications yet." /> : data.applications.map((application) => <div key={application.id} className="rounded-lg border border-slate-200 p-4 text-sm"><p className="font-semibold text-slate-900">{application.visa_destinations?.country_name}</p><p className="mt-1 capitalize text-slate-600">{application.status.replace(/_/g, " ")}</p><p className="mt-1 text-xs text-slate-500">{application.purpose_of_travel}</p>{application.admin_notes && <p className="mt-2 rounded bg-amber-50 p-2 text-amber-900">Administrator note: {application.admin_notes}</p>}</div>)}</div></Card>{message && <p className="text-sm text-slate-700">{message}</p>}</div>;
}

function DocumentsSection({ documents }: { documents: any[] }) {
  async function download(id: string) {
    const res = await fetch(`/api/dashboard/documents/${id}/download`);
    const json = await res.json();
    if (json.url) window.open(json.url, "_blank");
  }
  return (
    <Card title="My Documents">
      {documents.length === 0 ? (
        <EmptyState text="No documents available." />
      ) : (
        <ul className="space-y-2">
          {documents.map((d) => (
            <li key={d.id} className="flex items-center justify-between text-sm">
              <span className="text-slate-800">{d.title}</span>
              <button onClick={() => download(d.id)} className="text-slate-900 underline">
                Download
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MembershipSection({ profile, history }: { profile: any; history: any[] }) {
  return (
    <div className="space-y-6">
      <Card title="My Membership">
        <dl className="grid grid-cols-2 gap-y-3 text-sm">
          <dt className="text-slate-500">Level</dt>
          <dd className="text-slate-900">{profile.membershipLevel?.name ?? "â€”"}</dd>
          <dt className="text-slate-500">Position</dt>
          <dd className="text-slate-900">{profile.position?.name ?? "â€”"}</dd>
          <dt className="text-slate-500">Status</dt>
          <dd className="text-slate-900 capitalize">{profile.status}</dd>
          <dt className="text-slate-500">Membership deadline</dt>
          <dd className="text-slate-900">{profile.membershipDeadline ? new Date(`${profile.membershipDeadline}T12:00:00`).toLocaleDateString() : "Not set"}</dd>
        </dl>
      </Card>
      {history?.length > 0 && (
        <Card title="Membership History">
          <ul className="space-y-2 text-sm">
            {history.map((h: any) => (
              <li key={h.id} className="text-slate-700">
                {h.change_type}: {h.old_label ?? "â€”"} â†’ {h.new_label ?? "â€”"} ({new Date(h.changed_at).toLocaleDateString()})
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function BalanceSection({ balance, onViewItems }: { balance: any; onViewItems: () => void }) {
  if (!balance) return <Card title="My Balance"><EmptyState text="Balance is not available." /></Card>;
  return (
    <div className="space-y-6"><Card title="My Balance">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <Stat label="Current Balance" value={balance.current_balance} />
        <Stat label="Total Credits" value={balance.total_credits} />
        <Stat label="Total Debits" value={balance.total_debits} />
        <Stat label="Pending Withdrawals" value={balance.pending_withdrawals} />
      </div>
    </Card><WithdrawSection onViewItems={onViewItems} /></div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 bg-slate-50 rounded-lg p-3 sm:p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums text-slate-900 sm:text-xl">${Number(value ?? 0).toFixed(2)}</p>
    </div>
  );
}

function TransactionsSection({ transactions }: { transactions: any[] }) {
  return (
    <Card title="Transactions">
      {transactions.length === 0 ? (
        <EmptyState text="No transactions yet." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="border-b border-slate-200 px-5 py-3">Date</th>
              <th className="border-b border-slate-200 px-5 py-3">Type</th>
              <th className="border-b border-slate-200 px-5 py-3">Amount</th>
              <th className="border-b border-slate-200 px-5 py-3">Description</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => (
              <tr key={t.id} className="transition-colors hover:bg-slate-50">
                <td className="border-b border-slate-100 px-5 py-4 whitespace-nowrap text-slate-600">{new Date(t.created_at).toLocaleDateString()}</td>
                <td className="border-b border-slate-100 px-5 py-4 capitalize text-slate-800">{t.type}</td>
                <td className="border-b border-slate-100 px-5 py-4 font-semibold whitespace-nowrap text-slate-900">${Number(t.amount).toFixed(2)}</td>
                <td className="text-slate-500">{t.description ?? "â€”"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </Card>
  );
}

function useSubmitForm(url: string) {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function submit(payload: Record<string, unknown>) {
    setStatus("submitting");
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatus("error");
        setMessage(json.error || "Something went wrong.");
        return;
      }
      setStatus("success");
      setMessage("Request submitted.");
    } catch {
      setStatus("error");
      setMessage("Something went wrong.");
    }
  }

  return { submit, status, message };
}

function WithdrawSection({ onViewItems }: { onViewItems: () => void }) {
  const { submit, status, message } = useSubmitForm("/api/dashboard/withdraw");
  const [amount, setAmount] = useState("");
  const [setup, setSetup] = useState<{ countryCode: string | null; banks: any[]; accounts: any[]; cryptoNetworks: string[]; eligibility: { eligible: boolean; requirementsConfigured?: boolean; requiredItems: any[]; missingItems: any[] } }>({ countryCode: null, banks: [], accounts: [], cryptoNetworks: [], eligibility: { eligible: false, requiredItems: [], missingItems: [] } });
  const [method, setMethod] = useState<"bank" | "crypto">("bank");
  const [cryptoNetwork, setCryptoNetwork] = useState(""); const [cryptoAddress, setCryptoAddress] = useState("");
  const [payoutAccountId, setPayoutAccountId] = useState("");
  const [bankId, setBankId] = useState(""); const [accountHolderName, setAccountHolderName] = useState(""); const [accountReference, setAccountReference] = useState("");
  useEffect(() => { fetch("/api/dashboard/withdraw").then((response) => response.json()).then((json) => setSetup(json)); }, []);
  async function addAccount() { const response = await fetch("/api/dashboard/withdraw", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "addPayoutAccount", bankId, accountHolderName, accountReference }) }); if (response.ok) { const json = await fetch("/api/dashboard/withdraw").then((item) => item.json()); setSetup(json); setBankId(""); setAccountHolderName(""); setAccountReference(""); } }

  return (
    <Card title="Withdraw">
      {!setup.eligibility?.eligible ? <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5"><h3 className="font-semibold text-amber-950">Withdrawal Unavailable</h3><p className="mt-2 text-sm leading-6 text-amber-900">{setup.eligibility?.requirementsConfigured === false ? "Your withdrawal is locked until an administrator sets the required membership items for your level and they are purchased." : "Your withdrawal is currently restricted because your required membership items have not yet been fully purchased. Please complete the required items listed in your membership Items table before requesting a withdrawal."}</p>{setup.eligibility?.missingItems?.length > 0 && <p className="mt-3 text-sm text-amber-900">Missing items: {setup.eligibility.missingItems.map((item: any) => item.name).join(", ")}</p>}<button type="button" onClick={onViewItems} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">View Required Items</button></div> : <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit({ amount: Number(amount), method, payoutAccountId: method === "bank" ? payoutAccountId : null, cryptoNetwork: method === "crypto" ? cryptoNetwork : null, cryptoAddress: method === "crypto" ? cryptoAddress : null });
        }}
        className="space-y-3 max-w-sm"
      >
        <FormInput label="Amount" type="number" value={amount} onChange={setAmount} />
        <label className="block text-sm font-medium text-slate-700">Withdrawal method<select value={method} onChange={(event) => setMethod(event.target.value as "bank" | "crypto")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="bank">Bank</option><option value="crypto">Crypto</option></select></label>
        {method === "bank" ? <>{setup.countryCode ? <label className="block text-sm font-medium text-slate-700">Payout account<select value={payoutAccountId} onChange={(event) => setPayoutAccountId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select an account</option>{setup.accounts.map((account) => <option key={account.id} value={account.id}>{account.banks?.name} · {account.account_reference}</option>)}</select></label> : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Your administrator must set your country before bank withdrawals can be configured.</p>}
        {setup.countryCode && <div className="rounded-lg border border-slate-200 p-3 space-y-2"><p className="text-sm font-medium text-slate-700">Add bank account ({setup.countryCode})</p><select value={bankId} onChange={(event) => setBankId(event.target.value)} className="w-full rounded border border-slate-300 px-2 py-2 text-sm"><option value="">Select bank</option>{setup.banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}</select><input value={accountHolderName} onChange={(event) => setAccountHolderName(event.target.value)} placeholder="Account holder name" className="w-full rounded border border-slate-300 px-2 py-2 text-sm" /><input value={accountReference} onChange={(event) => setAccountReference(event.target.value)} placeholder="Account number / IBAN" className="w-full rounded border border-slate-300 px-2 py-2 text-sm" /><button type="button" onClick={addAccount} className="text-sm font-medium text-sky-700">Save bank account</button></div>}</> : <><label className="block text-sm font-medium text-slate-700">Crypto network<select value={cryptoNetwork} onChange={(event) => setCryptoNetwork(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select a network</option>{setup.cryptoNetworks.map((network) => <option key={network} value={network}>{network}</option>)}</select></label><label className="block text-sm font-medium text-slate-700">Wallet address<input value={cryptoAddress} onChange={(event) => setCryptoAddress(event.target.value)} required maxLength={300} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label></>}
        <p className="text-xs text-slate-500">Your request stays pending and the amount remains reserved until an administrator approves it.</p>
        <SubmitButton status={status} label="Submit Withdrawal Request" />
        {message && <StatusMessage status={status} message={message} />}
      </form>
      </>}
    </Card>
  );
}

function DonateSection() {
  const { submit, status, message } = useSubmitForm("/api/dashboard/donate");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [methods, setMethods] = useState<any[]>([]);
  const [donationMethodId, setDonationMethodId] = useState("");
  useEffect(() => { fetch("/api/dashboard/donate").then((response) => response.json()).then((json) => setMethods(json.methods ?? [])); }, []);

  return (
    <Card title="Donate">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit({ amount: Number(amount), note, donationMethodId: donationMethodId || null });
        }}
        className="space-y-3 max-w-sm"
      >
        <FormInput label="Amount" type="number" value={amount} onChange={setAmount} />
        {methods.length > 0 && <label className="block text-sm font-medium text-slate-700">Donation Method<select value={donationMethodId} onChange={(event) => setDonationMethodId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select a method</option>{methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select>{methods.find((method) => method.id === donationMethodId)?.instructions && <span className="mt-1 block text-xs font-normal text-slate-500">{methods.find((method) => method.id === donationMethodId).instructions}</span>}</label>}
        <FormInput label="Note (optional)" value={note} onChange={setNote} />
        <SubmitButton status={status} label="Submit Donation" />
        {message && <StatusMessage status={status} message={message} />}
      </form>
    </Card>
  );
}

function AnnouncementsSection({ announcements }: { announcements: any[] }) {
  return (
    <Card title="Announcements">
      {announcements.length === 0 ? (
        <EmptyState text="No announcements right now." />
      ) : (
        <ul className="space-y-4">
          {announcements.map((a) => (
            <li key={a.id}>
              <p className="text-sm font-medium text-slate-900">{a.title}</p>
              <p className="text-sm text-slate-600 mt-1">{a.body}</p>
              <p className="text-xs text-slate-400 mt-1">{new Date(a.published_at).toLocaleDateString()}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function FormInput({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
      />
    </div>
  );
}

function SubmitButton({ status, label }: { status: string; label: string }) {
  return (
    <button
      type="submit"
      disabled={status === "submitting"}
      className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
    >
      {status === "submitting" ? "Submitting..." : label}
    </button>
  );
}

function StatusMessage({ status, message }: { status: string; message: string }) {
  return (
    <p className={`text-sm ${status === "error" ? "text-red-600" : "text-green-600"}`}>{message}</p>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p className="text-sm text-slate-400">{text}</p>;
}
