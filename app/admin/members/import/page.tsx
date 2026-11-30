"use client";

import { useState } from "react";

export default function ImportMembersPage() {
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsv(String(reader.result));
    reader.readAsText(file);
  }

  async function handlePreview() {
    setError(null);
    setResult(null);
    const res = await fetch("/api/admin/members/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv, mode: "preview" }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      setPreview(null);
      return;
    }
    setPreview(json);
  }

  async function handleConfirm() {
    setImporting(true);
    const res = await fetch("/api/admin/members/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv, mode: "confirm" }),
    });
    const json = await res.json();
    setImporting(false);
    if (!res.ok) {
      setError(json.error);
      return;
    }
    setResult(`Imported ${json.imported} members.`);
    setPreview(null);
  }

  return (
    <main className="p-8 max-w-2xl mx-auto space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Import Members</h1>
      <p className="text-sm text-slate-500">
        Upload a CSV with columns: Registration Number, First Name, Last Name, Email, Phone, Membership Level,
        Position, Branch, Join Date, Status.
      </p>

      <input type="file" accept=".csv" onChange={handleFile} className="text-sm" />

      {csv && (
        <button
          onClick={handlePreview}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800"
        >
          Preview Import
        </button>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && <p className="text-sm text-green-600">{result}</p>}

      {preview && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-sm">
          <p className="font-medium">{preview.readyToImport} members ready to import</p>
          <p>{preview.duplicatesInFileCount + preview.alreadyExistsCount} duplicate registration numbers</p>
          <p>{preview.missingRequiredCount} records missing required information</p>
          <p>{preview.invalidReferenceCount} records with invalid membership data</p>
          <button
            onClick={handleConfirm}
            disabled={importing || preview.readyToImport === 0}
            className="mt-3 rounded-lg bg-green-700 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {importing ? "Importing..." : `Confirm Import (${preview.readyToImport})`}
          </button>
        </div>
      )}
    </main>
  );
}
