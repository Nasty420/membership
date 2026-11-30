"use client";

import { useEffect, useState } from "react";

type PayoutAccount = {
  account_holder_name: string;
  account_reference: string;
  banks?: { name: string; country_code: string; payout_instructions?: string | null } | null;
} | null;

type RequestRow = {
  id: string;
  amount: number;
  method?: string | null;
  destination_details?: string | null;
  payout_account?: PayoutAccount;
  reference?: string | null;
  reference_note?: string | null;
  request_type?: string;
  receipt_url?: string | null;
  requested_at: string;
  payment_methods?: { name: string } | null;
  receipt_is_pdf?: boolean;
  members: {
    registration_number: string;
    first_name: string | null;
    last_name: string | null;
    membership_deadline?: string | null;
  } | null;
};

type Data = {
  withdrawals: RequestRow[];
  topups: RequestRow[];
  donations: RequestRow[];
  membershipDeposits: RequestRow[];
};

export default function FinancialRequestsPage() {
  const [data, setData] = useState<Data>({ withdrawals: [], topups: [], donations: [], membershipDeposits: [] });
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const response = await fetch("/api/admin/financial-requests");
    const json = await response.json();
    if (!response.ok) setError(json.error);
    else setData(json);
  }

  useEffect(() => { void load(); }, []);

  async function resolve(type: string, id: string, resolution: string, notes?: string) {
    setError(null);
    const response = await fetch("/api/admin/financial-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id, resolution, notes }),
    });
    const json = await response.json();
    if (!response.ok) setError(json.error);
    else await load();
  }

  return (
    <main className="mx-auto max-w-6xl p-6 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Financial Requests</h1>
      <p className="mt-1 text-sm text-slate-500">Review member payment proof and withdrawal requests. Completing a deposit credits the matching balance and records an audit transaction.</p>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <RequestList title="Membership deposits" type="membership_deposit" rows={data.membershipDeposits} onResolve={resolve} />
        <RequestList title="General balance top-ups" type="topup" rows={data.topups} onResolve={resolve} />
        <RequestList title="Withdrawals" type="withdrawal" rows={data.withdrawals} onResolve={resolve} />
        <RequestList title="Donations" type="donation" rows={data.donations} onResolve={resolve} />
      </div>
    </main>
  );
}

function RequestList({
  title,
  type,
  rows,
  onResolve,
}: {
  title: string;
  type: string;
  rows: RequestRow[];
  onResolve: (type: string, id: string, resolution: string, notes?: string) => void;
}) {
  const successResolution = type === "donation" ? "confirmed" : type === "membership_deposit" ? "completed" : "approved";

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">{title} <span className="text-sm font-normal text-slate-400">({rows.length})</span></h2>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.length === 0 ? (
          <li className="py-3 text-sm text-slate-400">No pending requests.</li>
        ) : rows.map((row) => (
          <li key={row.id} className="py-3 text-sm">
            <p className="font-medium text-slate-800">
              {row.members?.registration_number} · ${Number(row.amount).toFixed(2)}
              {row.request_type === "extension" ? " · 7-day extension" : type === "membership_deposit" ? " · initial deposit" : ""}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {row.members?.first_name} {row.members?.last_name}
              {(row.payment_methods?.name || row.method) ? ` · ${row.payment_methods?.name ?? row.method}` : ""}
              {row.request_type === "extension" ? ` · Current deadline ${row.members?.membership_deadline ?? "not set"}` : ""}
            </p>
            {type === "withdrawal" && <PayoutDetails row={row} />}
            {(row.reference || row.reference_note) && <p className="mt-1 text-xs text-slate-600">Reference: {row.reference || row.reference_note}</p>}
            {row.receipt_url && (
              <a href={row.receipt_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-sky-700">
                {row.receipt_is_pdf ? <span className="grid h-16 w-16 place-items-center rounded border bg-slate-50">PDF</span> : <img src={row.receipt_url} alt="Payment proof" className="h-16 w-16 rounded border object-cover" />}
                View payment proof
              </a>
            )}
            {(type === "topup" || type === "membership_deposit") && !row.receipt_url && <p className="mt-2 text-xs text-amber-700">Payment proof unavailable</p>}
            <div className="mt-3 flex gap-2">
              <button onClick={() => onResolve(type, row.id, successResolution)} className="rounded bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white">
                {type === "donation" ? "Confirm" : type === "membership_deposit" ? "Verify payment and complete" : type === "withdrawal" ? "Approve withdrawal" : "Approve"}
              </button>
              <button
                onClick={() => {
                  const reason = window.prompt("Reason for rejection");
                  if (reason?.trim()) onResolve(type, row.id, "rejected", reason.trim());
                }}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PayoutDetails({ row }: { row: RequestRow }) {
  if (!row.payout_account) {
    return (
      <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
        <p className="font-semibold">Payout details</p>
        <p className="mt-1 break-words">{row.destination_details || row.method || "No payout details were saved with this request."}</p>
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
      <p className="font-semibold">Payout details</p>
      <p className="mt-1">{row.payout_account.banks?.name ?? "Bank"} ({row.payout_account.banks?.country_code ?? ""})</p>
      <p>Account holder: {row.payout_account.account_holder_name}</p>
      <p className="break-all">Account: {row.payout_account.account_reference}</p>
      {row.payout_account.banks?.payout_instructions && <p className="mt-1 whitespace-pre-wrap">Instructions: {row.payout_account.banks.payout_instructions}</p>}
    </div>
  );
}
