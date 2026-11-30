"use client";

import { useEffect, useState } from "react";

export default function MemberFieldsPage() {
  const [fields, setFields] = useState<any[]>([]);
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState("text");
  const [selectOptions, setSelectOptions] = useState("");
  const [isRequired, setIsRequired] = useState(false);
  const [visibleOnDashboard, setVisibleOnDashboard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/member-fields");
    const json = await res.json();
    setFields(json.fields ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function addField(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/admin/member-fields", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, fieldType, selectOptions: selectOptions.split("\n").map((item) => item.trim()).filter(Boolean), isRequired, visibleOnDashboard }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    setLabel("");
    setSelectOptions("");
    load();
  }

  return (
    <main className="p-8 max-w-xl mx-auto space-y-6">
      <h1 className="text-xl font-semibold text-slate-900">Member Fields</h1>
      <p className="text-sm text-slate-500">
        Add custom fields organizations need to track — no code changes required.
      </p>

      <form onSubmit={addField} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Field label, e.g. Chapter Number"
          required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={fieldType}
          onChange={(e) => setFieldType(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {["text", "number", "date", "boolean", "select", "textarea"].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {fieldType === "select" && <textarea value={selectOptions} onChange={(e) => setSelectOptions(e.target.value)} placeholder={"One option per line\nExample: Standard\nPremium"} required rows={4} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isRequired} onChange={(e) => setIsRequired(e.target.checked)} />
          Required
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={visibleOnDashboard}
            onChange={(e) => setVisibleOnDashboard(e.target.checked)}
          />
          Visible on member dashboard
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800">
          Add Field
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold mb-3">Existing Fields</h2>
        <ul className="text-sm space-y-1">
          {fields.map((f) => (
            <li key={f.id}>
              {f.label} <span className="text-slate-400">({f.field_type})</span>
            </li>
          ))}
          {fields.length === 0 && <p className="text-slate-400">No custom fields yet.</p>}
        </ul>
      </div>
    </main>
  );
}
