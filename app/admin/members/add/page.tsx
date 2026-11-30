"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supportedCountries } from "@/lib/countries";

type LookupItem = { id: string; name: string };
type CustomField = {
  id: string;
  label: string;
  field_type: "text" | "number" | "date" | "boolean" | "select" | "textarea";
  select_options: string[] | null;
  is_required: boolean;
};

const initialForm = {
  registrationNumber: "",
  firstName: "",
  lastName: "",
  displayName: "",
  profilePhotoUrl: "",
  dateOfBirth: "",
  membershipStartDate: "",
  membershipLevelId: "",
  positionId: "",
  branchId: "",
  status: "active",
  email: "",
  phone: "",
  address: "",
  biography: "",
  countryCode: "",
  notes: "",
  publicDirectoryVisible: false,
};

export default function AddMemberPage() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [lookups, setLookups] = useState<{ levels: LookupItem[]; positions: LookupItem[]; branches: LookupItem[]; customFields: CustomField[] }>({
    levels: [],
    positions: [],
    branches: [],
    customFields: [],
  });
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/member-setup")
      .then((res) => res.json())
      .then((data) => setLookups(data));
  }, []);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const missingCustomField = lookups.customFields.find((field) => field.is_required && !customValues[field.id]?.trim());
    if (missingCustomField) {
      setError(`${missingCustomField.label} is required.`);
      return;
    }

    setSaving(true);
    const res = await fetch("/api/admin/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        membershipLevelId: form.membershipLevelId || null,
        positionId: form.positionId || null,
        branchId: form.branchId || null,
        customFields: Object.entries(customValues)
          .filter(([, value]) => value !== "")
          .map(([fieldId, value]) => ({ fieldId, value })),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Could not create member.");
      return;
    }
    router.push(`/admin/members/${json.member.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-4xl p-6 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Add Member</h1>
      <p className="mt-1 text-sm text-slate-500">
        Pre-register a member using the organization&apos;s existing registration number. It is stored exactly as entered.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        <FormSection title="Identity">
          <Field label="Registration Number" required><input value={form.registrationNumber} onChange={(e) => set("registrationNumber", e.target.value)} placeholder="REG-000123" required className={inputClass} /></Field>
          <Field label="First Name"><input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} className={inputClass} /></Field>
          <Field label="Last Name"><input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} className={inputClass} /></Field>
          <Field label="Display Name"><input value={form.displayName} onChange={(e) => set("displayName", e.target.value)} className={inputClass} /></Field>
          <Field label="Profile Photo URL"><input type="url" value={form.profilePhotoUrl} onChange={(e) => set("profilePhotoUrl", e.target.value)} className={inputClass} /></Field>
          <Field label="Date of Birth"><input type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} className={inputClass} /></Field>
        </FormSection>

        <FormSection title="Membership">
          <Field label="Membership Start Date"><input type="date" value={form.membershipStartDate} onChange={(e) => set("membershipStartDate", e.target.value)} className={inputClass} /></Field>
          <SelectField label="Membership Level" value={form.membershipLevelId} onChange={(value) => set("membershipLevelId", value)} options={lookups.levels} />
          <SelectField label="Organization Position" value={form.positionId} onChange={(value) => set("positionId", value)} options={lookups.positions} />
          <SelectField label="Branch / Chapter" value={form.branchId} onChange={(value) => set("branchId", value)} options={lookups.branches} />
          <Field label="Status"><select value={form.status} onChange={(e) => set("status", e.target.value)} className={inputClass}>{["active", "inactive", "suspended", "archived"].map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}</select></Field>
        </FormSection>

        <FormSection title="Contact and profile" singleColumn>
          <Field label="Email"><input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={inputClass} /></Field>
          <Field label="Phone"><input value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputClass} /></Field>
          <Field label="Address"><textarea value={form.address} onChange={(e) => set("address", e.target.value)} className={inputClass} rows={2} /></Field>
          <Field label="Biography"><textarea value={form.biography} onChange={(e) => set("biography", e.target.value)} className={inputClass} rows={3} /></Field>
          <Field label="Country"><select value={form.countryCode} onChange={(e) => set("countryCode", e.target.value)} className={inputClass}><option value="">Not set</option>{(["Africa", "Europe", "Americas"] as const).map((region) => <optgroup key={region} label={region}>{supportedCountries.filter((country) => country.region === region).map((country) => <option key={country.code} value={country.code}>{country.name} ({country.code})</option>)}</optgroup>)}</select><span className="mt-1 block text-xs font-normal text-slate-500">Used to show the member&apos;s available payout banks.</span></Field>
          <Field label="Internal Notes"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} className={inputClass} rows={3} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.publicDirectoryVisible} onChange={(e) => set("publicDirectoryVisible", e.target.checked)} /> Include this member in the public directory</label>
        </FormSection>

        {lookups.customFields.length > 0 && <FormSection title="Organization fields">{lookups.customFields.map((field) => <CustomFieldInput key={field.id} field={field} value={customValues[field.id] ?? ""} onChange={(value) => setCustomValues((values) => ({ ...values, [field.id]: value }))} />)}</FormSection>}

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">{saving ? "Creating member..." : "Create Member"}</button>
      </form>
    </main>
  );
}

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900";

function FormSection({ title, children, singleColumn = false }: { title: string; children: React.ReactNode; singleColumn?: boolean }) { return <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-semibold text-slate-900">{title}</h2><div className={`mt-4 grid gap-4 ${singleColumn ? "grid-cols-1" : "md:grid-cols-2"}`}>{children}</div></section>; }
function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) { return <label className="block text-sm font-medium text-slate-700">{label}{required && <span className="ml-1 text-red-600">*</span>}{children}</label>; }
function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: LookupItem[] }) { return <Field label={label}><select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}><option value="">Not assigned</option>{options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></Field>; }
function CustomFieldInput({ field, value, onChange }: { field: CustomField; value: string; onChange: (value: string) => void }) { if (field.field_type === "boolean") return <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={value === "true"} onChange={(e) => onChange(e.target.checked ? "true" : "false")} />{field.label}{field.is_required && <span className="text-red-600">*</span>}</label>; if (field.field_type === "select") return <Field label={field.label} required={field.is_required}><select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}><option value="">Select an option</option>{(field.select_options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select></Field>; if (field.field_type === "textarea") return <Field label={field.label} required={field.is_required}><textarea value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} rows={3} /></Field>; return <Field label={field.label} required={field.is_required}><input type={field.field_type === "number" ? "number" : field.field_type === "date" ? "date" : "text"} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} /></Field>; }
