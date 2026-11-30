"use client";

import { useEffect, useState, use as usePromise } from "react";
import { supportedCountries } from "@/lib/countries";

export default function AdminMemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRegChange, setShowRegChange] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  async function load() {
    const res = await fetch(`/api/admin/members/${id}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    setData(json);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function updateStatus(status: string) {
    await fetch(`/api/admin/members/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  }

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!data) return <main className="p-8 text-slate-400">Loading...</main>;

  const { member, benefits, assets, documents, balance, membershipDepositBalance, transactions, history, security, actionWarning, communityMemberships } = data;

  return (
    <main className="w-full max-w-none space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {member.first_name} {member.last_name}
          </h1>
          <p className="text-sm text-slate-500">{member.registration_number}</p>
        </div>
        <div className="flex gap-2 items-center">
          <button onClick={() => setShowEditor(true)} className="text-sm text-slate-600 underline">Edit Member</button>
          <select
            value={member.status}
            onChange={(e) => updateStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm capitalize"
          >
            {["active", "inactive", "suspended", "archived"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowRegChange(true)}
            className="text-sm text-slate-600 underline"
          >
            Change Registration Number
          </button>
        </div>
      </div>

      {showRegChange && (
        <RegistrationChangeForm
          memberId={id}
          currentNumber={member.registration_number}
          onDone={() => {
            setShowRegChange(false);
            load();
          }}
          onCancel={() => setShowRegChange(false)}
        />
      )}
      {showEditor && <><EditMemberForm memberId={id} member={member} onDone={() => { setShowEditor(false); load(); }} onCancel={() => setShowEditor(false)} /><MemberCountryEditor memberId={id} countryCode={member.country_code} onSaved={load} /></>}

      <MemberActionWarning memberId={id} warning={actionWarning} onDone={load} />
      <MemberCommunityAccess memberId={id} memberships={communityMemberships ?? []} onDone={load} />

      <MemberResources memberId={id} assignedBenefits={benefits ?? []} onChanged={load} />

      <Section title="Profile">
        <AdminProfilePhoto memberId={id} initialValue={member.profile_photo_url} />
        <dl className="grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-slate-500">Email</dt>
          <dd>{member.email ?? "—"}</dd>
          <dt className="text-slate-500">Phone</dt>
          <dd>{member.phone ?? "—"}</dd>
          <dt className="text-slate-500">Country</dt>
          <dd>{member.country_code ?? "Not set"}</dd>
          <dt className="text-slate-500">Membership Start</dt>
          <dd>{member.membership_start_date ?? "—"}</dd>
          <dt className="text-slate-500">Public Directory Visible</dt>
          <dd>{member.public_directory_visible ? "Yes" : "No"}</dd>
        </dl>
      </Section>

      <MemberPasswordReset memberId={id} passwordSet={Boolean(security?.passwordSet)} />

      <Section title="Balance">
        {balance ? (
          <div className="grid grid-cols-4 gap-3 text-sm">
            <Stat label="Current" value={balance.current_balance} />
            <Stat label="Credits" value={balance.total_credits} />
            <Stat label="Debits" value={balance.total_debits} />
            <Stat label="Pending Withdrawals" value={balance.pending_withdrawals} />
          </div>
        ) : (
          <p className="text-sm text-slate-400">No balance record.</p>
        )}
      </Section>

      <BalanceAdjustment memberId={id} onDone={load} />

      <Section title="Membership deposit balance">
        <div className="grid grid-cols-3 gap-3 text-sm">
          <Stat label="Current" value={membershipDepositBalance?.current_balance ?? 0} />
          <Stat label="Credits" value={membershipDepositBalance?.total_credits ?? 0} />
          <Stat label="Debits" value={membershipDepositBalance?.total_debits ?? 0} />
        </div>
        <p className="mt-3 text-sm text-slate-500">Separate from the member&apos;s general balance. Adjustments are recorded in its own audit history.</p>
      </Section>
      <MembershipDepositAdjustment memberId={id} onDone={load} />

      <Section title="Benefits">
        {benefits?.length ? (
          <ul className="text-sm space-y-1">
            {benefits.map((b: any) => (
              <li key={b.id}>
                {b.benefits?.name} <span className="text-slate-400">({b.source})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No benefits assigned.</p>
        )}
      </Section>

      <Section title="Items / Assets">
        {assets?.length ? (
          <ul className="text-sm space-y-1">
            {assets.map((a: any) => (
              <li key={a.id}>
                {a.name} — {a.status}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No items assigned.</p>
        )}
      </Section>

      <Section title="Documents">
        {documents?.length ? (
          <ul className="text-sm space-y-1">
            {documents.map((d: any) => (
              <li key={d.id}>
                {d.title} {d.available_to_member ? "" : "(hidden from member)"}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No documents uploaded.</p>
        )}
      </Section>

      <Section title="Recent Transactions">
        {transactions?.length ? (
          <table className="w-full text-sm">
            <tbody>
              {transactions.slice(0, 10).map((t: any) => (
                <tr key={t.id} className="border-t border-slate-100">
                  <td className="py-1.5">{new Date(t.created_at).toLocaleDateString()}</td>
                  <td className="capitalize">{t.type}</td>
                  <td>${Number(t.amount).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-400">No transactions.</p>
        )}
      </Section>

      <Section title="Registration & Membership History">
        {history?.length ? (
          <ul className="text-sm space-y-1">
            {history.map((h: any) => (
              <li key={h.id}>
                {h.change_type}: {h.old_label ?? "—"} → {h.new_label ?? "—"} ({new Date(h.changed_at).toLocaleDateString()})
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No history recorded.</p>
        )}
      </Section>
    </main>
  );
}

function AdminProfilePhoto({ memberId, initialValue }: { memberId: string; initialValue: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    fetch(`/api/admin/members/${memberId}/profile-photo`).then((response) => response.json()).then((json) => setUrl(json.url ?? null)).catch(() => setUrl(null));
  }, [memberId, initialValue]);
  function selectFile(next: File | null) {
    setMessage(null);
    if (!next) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type) || next.size > 5 * 1024 * 1024) {
      setMessage("Choose a JPG, PNG, or WebP image no larger than 5 MB.");
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }
  async function upload() {
    if (!file) return;
    setSaving(true); setMessage(null);
    const form = new FormData(); form.set("file", file);
    try {
      const response = await fetch(`/api/admin/members/${memberId}/profile-photo`, { method: "POST", body: form });
      const json = await response.json();
      if (!response.ok) { setMessage(json.error || "Unable to update the profile picture."); return; }
      setUrl(json.url ?? preview); setFile(null); setPreview(null); setMessage("Profile picture updated.");
    } catch { setMessage("Unable to update the profile picture. Try again."); }
    finally { setSaving(false); }
  }
  return <div className="mb-5 flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-4">
    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-slate-200">{(preview || url) && <img src={preview || url || ""} alt="Member profile" className="h-full w-full object-cover" />}</div>
    <div className="space-y-2"><p className="text-sm font-medium text-slate-800">Profile picture</p><div className="flex flex-wrap items-center gap-2"><label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">{url ? "Change picture" : "Upload picture"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => selectFile(event.target.files?.[0] ?? null)} /></label>{file && <><button type="button" onClick={upload} disabled={saving} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving..." : "Save picture"}</button><button type="button" onClick={() => { setFile(null); setPreview(null); }} className="px-2 py-2 text-sm text-slate-600">Cancel</button></>}</div><p className="text-xs text-slate-500">JPG, PNG, or WebP up to 5 MB. The selected image is previewed before saving.</p>{message && <p role="status" className="text-xs text-slate-700">{message}</p>}</div>
  </div>;
}

function MemberCountryEditor({ memberId, countryCode, onSaved }: { memberId: string; countryCode: string | null; onSaved: () => void }) {
  const [value, setValue] = useState(countryCode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(countryCode ?? ""), [countryCode]);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(null);
    const response = await fetch(`/api/admin/members/${memberId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ countryCode: value }) });
    const json = await response.json(); setSaving(false);
    if (!response.ok) { setError(json.error || "Could not save country."); return; }
    onSaved();
  }
  return <form onSubmit={save} className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-5"><h2 className="text-base font-semibold text-slate-900">Withdrawal country</h2><p className="mt-1 text-sm text-slate-600">Set the member&apos;s country to show its available payout banks and enable withdrawal setup.</p><div className="mt-3 flex flex-col gap-3 sm:flex-row"><select value={value} onChange={(event) => setValue(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"><option value="">Not set</option>{(["Africa", "Europe", "Americas"] as const).map((region) => <optgroup key={region} label={region}>{supportedCountries.filter((country) => country.region === region).map((country) => <option key={country.code} value={country.code}>{country.name} ({country.code})</option>)}</optgroup>)}</select><button disabled={saving} className={buttonClass}>{saving ? "Saving..." : "Save country"}</button></div>{error && <p className="mt-2 text-sm text-red-600">{error}</p>}</form>;
}

function EditMemberForm({ memberId, member, onDone, onCancel }: { memberId: string; member: any; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ firstName: member.first_name ?? "", lastName: member.last_name ?? "", displayName: member.display_name ?? "", email: member.email ?? "", phone: member.phone ?? "", countryCode: member.country_code ?? "", address: member.address ?? "", biography: member.biography ?? "", notes: member.notes ?? "", membershipStartDate: member.membership_start_date ?? "", membershipDeadline: member.membership_deadline ?? "", membershipLevelId: member.membership_level_id ?? "", positionId: member.position_id ?? "", branchId: member.branch_id ?? "", publicDirectoryVisible: !!member.public_directory_visible });
  const [deadlineReason, setDeadlineReason] = useState("");
  const [setup, setSetup] = useState<{ levels: any[]; positions: any[]; branches: any[] }>({ levels: [], positions: [], branches: [] }); const [error, setError] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  useEffect(() => { fetch("/api/admin/member-setup").then((response) => response.json()).then((json) => setSetup(json)); }, []);
  function change(key: keyof typeof form, value: any) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event: React.FormEvent) { event.preventDefault(); setSaving(true); setError(null); const response = await fetch(`/api/admin/members/${memberId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, deadlineReason, membershipLevelId: form.membershipLevelId || null, positionId: form.positionId || null, branchId: form.branchId || null }) }); const json = await response.json(); setSaving(false); if (!response.ok) setError(json.error || "Could not update member."); else onDone(); }
  const selectClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
  return <form onSubmit={submit} className="rounded-xl border border-sky-200 bg-sky-50 p-5"><h2 className="text-base font-semibold text-slate-900">Edit Member</h2><div className="mt-4 grid gap-3 md:grid-cols-2">{([['firstName','First name'],['lastName','Last name'],['displayName','Display name'],['email','Email'],['phone','Phone'],['membershipStartDate','Membership start date'],['membershipDeadline','Membership deadline']] as const).map(([key,label]) => <label key={key} className="text-sm font-medium text-slate-700">{label}<input type={key === 'email' ? 'email' : key === 'membershipStartDate' || key === 'membershipDeadline' ? 'date' : 'text'} value={form[key]} onChange={(event) => change(key, event.target.value)} className={`mt-1 ${selectClass}`} /></label>)}<label className="text-sm font-medium text-slate-700 md:col-span-2">Reason for changing the membership deadline<input value={deadlineReason} onChange={(event) => setDeadlineReason(event.target.value)} className={`mt-1 ${selectClass}`} placeholder="Required only when you change the deadline" /></label><label className="text-sm font-medium text-slate-700">Membership level<select value={form.membershipLevelId} onChange={(event) => change('membershipLevelId', event.target.value)} className={`mt-1 ${selectClass}`}><option value="">Not assigned</option>{setup.levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Position<select value={form.positionId} onChange={(event) => change('positionId', event.target.value)} className={`mt-1 ${selectClass}`}><option value="">Not assigned</option>{setup.positions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Branch<select value={form.branchId} onChange={(event) => change('branchId', event.target.value)} className={`mt-1 ${selectClass}`}><option value="">Not assigned</option>{setup.branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Address<textarea value={form.address} onChange={(event) => change('address', event.target.value)} className={`mt-1 ${selectClass}`} /></label><label className="text-sm font-medium text-slate-700">Biography<textarea value={form.biography} onChange={(event) => change('biography', event.target.value)} className={`mt-1 ${selectClass}`} /></label><label className="text-sm font-medium text-slate-700">Internal notes<textarea value={form.notes} onChange={(event) => change('notes', event.target.value)} className={`mt-1 ${selectClass}`} /></label></div><label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.publicDirectoryVisible} onChange={(event) => change('publicDirectoryVisible', event.target.checked)} /> Public directory visible</label>{error && <p className="mt-3 text-sm text-red-600">{error}</p>}<div className="mt-4 flex gap-2"><button disabled={saving} className={buttonClass}>{saving ? "Saving..." : "Save changes"}</button><button type="button" onClick={onCancel} className="text-sm text-slate-600">Cancel</button></div></form>;
}

function MemberCommunityAccess({ memberId, memberships, onDone }: { memberId: string; memberships: any[]; onDone: () => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  async function update(communityId: string, status: "active" | "suspended" | "removed") {
    setSaving(communityId); setMessage(null);
    const response = await fetch(`/api/admin/members/${memberId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setCommunityMessageAccess", communityId, status }) });
    const json = await response.json(); setSaving(null);
    if (!response.ok) return setMessage(json.error || "Could not update community access.");
    setMessage(status === "suspended" ? "Messaging suspended." : status === "removed" ? "Member removed from community." : "Messaging restored."); onDone();
  }
  return <Section title="Community messaging access"><p className="text-sm text-slate-500">Suspension prevents this member from viewing, sending, reacting to, or receiving messages in the selected community. Removal revokes membership entirely.</p>{memberships.length === 0 ? <p className="mt-3 text-sm text-slate-400">This member does not belong to an active community.</p> : <div className="mt-3 space-y-2">{memberships.map((entry) => <div key={entry.community_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-sm font-medium text-slate-900">{entry.communities?.name ?? "Community"}<span className="ml-2 text-xs font-normal capitalize text-slate-500">{entry.status}</span></span><span className="flex gap-2"><button type="button" disabled={saving === entry.community_id} onClick={() => update(entry.community_id, entry.status === "suspended" ? "active" : "suspended")} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50">{entry.status === "suspended" ? "Restore chat" : "Suspend chat"}</button><button type="button" disabled={saving === entry.community_id} onClick={() => update(entry.community_id, "removed")} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Remove</button></span></div>)}</div>}{message && <p className={`mt-3 text-sm ${message.includes("Could not") ? "text-red-700" : "text-emerald-700"}`}>{message}</p>}</Section>;
}

function MemberActionWarning({ memberId, warning, onDone }: { memberId: string; warning: any; onDone: () => void }) {
  const [days, setDays] = useState("3");
  const [note, setNote] = useState(warning?.note ?? "Complete the outstanding membership action to avoid permanent termination.");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setNote(warning?.note ?? "Complete the outstanding membership action to avoid permanent termination."); }, [warning?.note]);
  async function save() {
    const count = Number(days);
    if (!Number.isInteger(count) || count < 1 || count > 365) return setMessage("Choose a duration from 1 to 365 days.");
    setSaving(true); setMessage(null);
    const terminationAt = new Date(Date.now() + count * 24 * 60 * 60 * 1000).toISOString();
    const response = await fetch(`/api/admin/members/${memberId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setActionWarning", terminationAt, note }) });
    const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not save the warning.");
    setMessage("Member warning saved."); onDone();
  }
  async function resolve() {
    setSaving(true); setMessage(null);
    const response = await fetch(`/api/admin/members/${memberId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resolveActionWarning" }) });
    const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not clear the warning.");
    setMessage("Member warning cleared."); onDone();
  }
  return <section className="rounded-xl border border-amber-200 bg-amber-50 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-amber-950">Membership action warning</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-amber-900">Set an individual, visible notice for inactivity, incomplete membership, or an unclaimed balance. This creates a warning only; permanent termination remains a separate administrator decision.</p></div>{warning && <button type="button" disabled={saving} onClick={resolve} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-900">Clear warning</button>}</div>{warning && <p className="mt-3 rounded-lg border border-amber-200 bg-white/70 p-3 text-sm text-amber-950">Active until <b>{new Date(warning.termination_at).toLocaleString()}</b>: {warning.note}</p>}<div className="mt-4 grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"><label className="text-sm font-medium text-amber-950">Days to act<input type="number" min="1" max="365" value={days} onChange={(event) => setDays(event.target.value)} className="mt-1 block w-full rounded-lg border border-amber-300 bg-white px-3 py-2" /></label><label className="text-sm font-medium text-amber-950">Member-facing warning<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} className="mt-1 block min-h-20 w-full rounded-lg border border-amber-300 bg-white px-3 py-2" /></label><button type="button" disabled={saving} onClick={save} className="self-end rounded-lg bg-amber-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : warning ? "Update warning" : "Set warning"}</button></div>{message && <p className={`mt-3 text-sm ${message.includes("saved") || message.includes("cleared") ? "text-emerald-700" : "text-red-700"}`}>{message}</p>}</section>;
}

function MemberResources({ memberId, assignedBenefits, onChanged }: { memberId: string; assignedBenefits: any[]; onChanged: () => void }) {
  const [catalog, setCatalog] = useState<any[]>([]);
  const [benefitId, setBenefitId] = useState("");
  const [asset, setAsset] = useState({ name: "", description: "", referenceNumber: "", imageUrl: "", fileUrl: "", expirationDate: "" });
  const [documentTitle, setDocumentTitle] = useState(""); const [documentFile, setDocumentFile] = useState<File | null>(null); const [availableToMember, setAvailableToMember] = useState(true);
  const [message, setMessage] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  useEffect(() => { fetch(`/api/admin/members/${memberId}/resources`).then((response) => response.json()).then((json) => setCatalog(json.benefits ?? [])); }, [memberId]);
  async function jsonAction(payload: Record<string, unknown>) { setSaving(true); setMessage(null); const response = await fetch(`/api/admin/members/${memberId}/resources`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const json = await response.json(); setSaving(false); if (!response.ok) setMessage(json.error || "Could not save."); else { setMessage("Saved."); onChanged(); } return response.ok; }
  async function assignBenefit(event: React.FormEvent) { event.preventDefault(); if (await jsonAction({ action: "assignBenefit", benefitId })) setBenefitId(""); }
  async function addAsset(event: React.FormEvent) { event.preventDefault(); if (await jsonAction({ action: "addAsset", ...asset })) setAsset({ name: "", description: "", referenceNumber: "", imageUrl: "", fileUrl: "", expirationDate: "" }); }
  async function uploadDocument(event: React.FormEvent) { event.preventDefault(); if (!documentFile) { setMessage("Choose a document to upload."); return; } setSaving(true); setMessage(null); const form = new FormData(); form.set("title", documentTitle); form.set("file", documentFile); form.set("availableToMember", String(availableToMember)); const response = await fetch(`/api/admin/members/${memberId}/resources`, { method: "POST", body: form }); const json = await response.json(); setSaving(false); if (!response.ok) setMessage(json.error || "Upload failed."); else { setMessage("Document uploaded."); setDocumentTitle(""); setDocumentFile(null); onChanged(); } }
  const assignedIds = new Set(assignedBenefits.map((benefit) => benefit.benefit_id));
  return <Section title="Assign Member Content"><p className="mb-4 text-sm text-slate-500">Assign direct benefits, record member assets, and upload documents to the private Supabase Storage bucket.</p><div className="grid gap-5 lg:grid-cols-3"><form onSubmit={assignBenefit} className="space-y-2 rounded-lg bg-slate-50 p-4"><h3 className="text-sm font-semibold">Benefit</h3><select value={benefitId} onChange={(event) => setBenefitId(event.target.value)} required className={fieldClass}><option value="">Select a benefit</option>{catalog.filter((benefit) => !assignedIds.has(benefit.id)).map((benefit) => <option key={benefit.id} value={benefit.id}>{benefit.name}</option>)}</select><button disabled={saving} className={buttonClass}>Assign benefit</button></form><form onSubmit={addAsset} className="space-y-2 rounded-lg bg-slate-50 p-4"><h3 className="text-sm font-semibold">Asset / Item</h3><input value={asset.name} onChange={(event) => setAsset({ ...asset, name: event.target.value })} placeholder="Asset name" required className={fieldClass} /><input value={asset.referenceNumber} onChange={(event) => setAsset({ ...asset, referenceNumber: event.target.value })} placeholder="Reference number" className={fieldClass} /><textarea value={asset.description} onChange={(event) => setAsset({ ...asset, description: event.target.value })} placeholder="Description" className={fieldClass} /><input type="url" value={asset.imageUrl} onChange={(event) => setAsset({ ...asset, imageUrl: event.target.value })} placeholder="Image URL (optional)" className={fieldClass} /><input type="date" value={asset.expirationDate} onChange={(event) => setAsset({ ...asset, expirationDate: event.target.value })} className={fieldClass} /><button disabled={saving} className={buttonClass}>Assign item</button></form><form onSubmit={uploadDocument} className="space-y-2 rounded-lg bg-slate-50 p-4"><h3 className="text-sm font-semibold">Private Document</h3><input value={documentTitle} onChange={(event) => setDocumentTitle(event.target.value)} placeholder="Document title" required className={fieldClass} /><input type="file" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} required className="block w-full text-sm" /><label className="flex gap-2 text-xs text-slate-600"><input type="checkbox" checked={availableToMember} onChange={(event) => setAvailableToMember(event.target.checked)} /> Available to member</label><button disabled={saving} className={buttonClass}>{saving ? "Saving..." : "Upload document"}</button></form></div>{message && <p className={`mt-3 text-sm ${message === "Saved." || message === "Document uploaded." ? "text-green-700" : "text-red-600"}`}>{message}</p>}</Section>;
}

function MemberPasswordReset({ memberId, passwordSet }: { memberId: string; passwordSet: boolean }) {
  const [isPasswordSet, setIsPasswordSet] = useState(passwordSet);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => setIsPasswordSet(passwordSet), [passwordSet]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (password !== confirmPassword) {
      setMessage("The passwords do not match.");
      return;
    }
    if (!confirmed) {
      setMessage("Confirm that you want to replace this member's password.");
      return;
    }
    setSaving(true);
    const response = await fetch(`/api/admin/members/${memberId}/credentials`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const json = await response.json();
    setSaving(false);
    if (!response.ok) {
      setMessage(json.error || "Could not save the password.");
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setConfirmed(false);
    setIsPasswordSet(true);
    setMessage(json.message || "Password saved.");
  }

  return <Section title="Member password"><p className="text-sm text-slate-500">{isPasswordSet ? "A password is set. Replacing it takes effect immediately." : "No password is set. The member currently uses registration-number access."}</p><form onSubmit={submit} className="mt-4 max-w-lg space-y-3"><label className="block text-sm font-medium text-slate-700">New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} required autoComplete="new-password" className={`mt-1 ${fieldClass}`} /></label><label className="block text-sm font-medium text-slate-700">Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={128} required autoComplete="new-password" className={`mt-1 ${fieldClass}`} /></label><label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" /> I confirm this will {isPasswordSet ? "replace" : "set"} the member&apos;s password.</label>{message && <p className={`text-sm ${message.includes("saved") || message.includes("set.") || message.includes("reset.") ? "text-emerald-700" : "text-red-600"}`}>{message}</p>}<button disabled={saving} className={buttonClass}>{saving ? "Saving..." : isPasswordSet ? "Reset password" : "Set password"}</button></form></Section>;
}

function BalanceAdjustment({ memberId, onDone }: { memberId: string; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState("credit");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/admin/members/${memberId}/balance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(amount), direction, description }),
    });
    const json = await response.json();
    if (!response.ok) setError(json.error || "Could not adjust balance.");
    else { setAmount(""); setDescription(""); setError(null); onDone(); }
  }

  return <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-semibold text-slate-900">Manual balance adjustment</h2><p className="mt-1 text-sm text-slate-500">Every credit or debit is recorded in the member transaction history.</p><div className="mt-3 flex flex-wrap gap-2"><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount" required className="w-28 rounded border border-slate-300 px-2 py-1.5 text-sm"/><select value={direction} onChange={(event) => setDirection(event.target.value)} className="rounded border border-slate-300 px-2 py-1.5 text-sm"><option value="credit">Credit</option><option value="debit">Debit</option></select><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Required audit description" required className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm"/><button className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white">Apply</button></div>{error && <p className="mt-2 text-sm text-red-600">{error}</p>}</form>;
}

function MembershipDepositAdjustment({ memberId, onDone }: { memberId: string; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState("credit");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/admin/members/${memberId}/membership-deposit-balance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: Number(amount), direction, description }) });
    const json = await response.json();
    if (!response.ok) setError(json.error || "Could not adjust membership deposit balance.");
    else { setAmount(""); setDescription(""); setError(null); onDone(); }
  }
  return <form onSubmit={submit} className="rounded-xl border border-amber-200 bg-amber-50 p-5"><h2 className="text-sm font-semibold text-slate-900">Manual membership deposit adjustment</h2><div className="mt-3 flex flex-wrap gap-2"><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount" required className="w-28 rounded border border-slate-300 px-2 py-1.5 text-sm"/><select value={direction} onChange={(event) => setDirection(event.target.value)} className="rounded border border-slate-300 px-2 py-1.5 text-sm"><option value="credit">Add</option><option value="debit">Debit</option></select><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Required audit description" required className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm"/><button className="rounded bg-amber-800 px-3 py-1.5 text-sm text-white">Apply</button></div>{error && <p className="mt-2 text-sm text-red-600">{error}</p>}</form>;
}

function RegistrationChangeForm({
  memberId,
  currentNumber,
  onDone,
  onCancel,
}: {
  memberId: string;
  currentNumber: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [newNumber, setNewNumber] = useState("");
  const [reason, setReason] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmChecked) {
      setError("Please confirm this change before proceeding.");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/members/${memberId}/change-registration`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newRegistrationNumber: newNumber, reason }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
      <p className="text-sm font-medium text-amber-900">
        Changing the registration number from <strong>{currentNumber}</strong>. All existing assets, benefits,
        documents, and transactions stay attached to this member.
      </p>
      <input
        value={newNumber}
        onChange={(e) => setNewNumber(e.target.value)}
        placeholder="New registration number"
        required
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <label className="flex items-center gap-2 text-sm text-amber-900">
        <input type="checkbox" checked={confirmChecked} onChange={(e) => setConfirmChecked(e.target.checked)} />
        I confirm I want to change this member's registration number.
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {saving ? "Saving..." : "Confirm Change"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-slate-600">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <h2 className="text-sm font-semibold text-slate-900 mb-3">{title}</h2>
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-slate-50 rounded-lg p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-semibold text-slate-900">${Number(value ?? 0).toFixed(2)}</p>
    </div>
  );
}

const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const buttonClass = "rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";
