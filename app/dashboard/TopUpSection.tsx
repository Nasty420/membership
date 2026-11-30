"use client";
import { useEffect, useState } from "react";

export default function TopUpSection() {
  const [data, setData] = useState<{ methods: any[]; requests: any[] }>({ methods: [], requests: [] });
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState("");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function load() {
    const response = await fetch("/api/dashboard/topup"); const json = await response.json();
    if (response.ok) setData(json); else setMessage(json.error || "Could not load top-up options.");
  }
  useEffect(() => { void load(); }, []);
  const method = data.methods.find((item) => item.id === methodId);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!methodId || !reference.trim() || !receipt) return setMessage("Choose a bank or crypto method, add the payment reference, and attach proof.");
    setSaving(true); setMessage(""); const form = new FormData();
    form.set("amount", amount); form.set("paymentMethodId", methodId); form.set("reference", reference); form.set("receipt", receipt);
    const response = await fetch("/api/dashboard/topup", { method: "POST", body: form }); const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not submit your top-up.");
    setAmount(""); setMethodId(""); setReference(""); setReceipt(null); setMessage("Top-up proof submitted for admin review."); await load();
  }
  return <div className="space-y-5"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold text-slate-900">Top Up</h2><p className="mt-1 text-sm text-slate-500">Add funds to your general profile balance with a bank or crypto payment. Your balance updates after admin review.</p>
    {data.methods.length === 0 ? <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">No active bank or crypto methods are available. Contact your administrator.</p> : <form onSubmit={submit} className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium text-slate-700">Amount<input type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
      <label className="text-sm font-medium text-slate-700">Bank or crypto<select required value={methodId} onChange={(event) => setMethodId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">Select a payment method</option>{data.methods.map((item) => <option key={item.id} value={item.id}>{item.method_type === "crypto" ? "Crypto" : "Bank"} · {item.name}</option>)}</select></label>
      {method && <div className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2"><b>{method.name}</b>{method.crypto_network && <p className="mt-1">Network: {method.crypto_network}</p>}{method.instructions && <p className="mt-1 whitespace-pre-wrap">{method.instructions}</p>}{method.payment_details && <p className="mt-1 whitespace-pre-wrap">{method.payment_details}</p>}{method.crypto_address && <p className="mt-1 break-all font-mono text-xs">{method.crypto_address}</p>}{method.payment_qr_code_url && <img src={method.payment_qr_code_url} alt="Payment QR code" className="mt-2 h-32 w-32 rounded object-contain" />}</div>}
      <label className="text-sm font-medium text-slate-700">Payment reference<input required value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
      <label className="text-sm font-medium text-slate-700">Payment screenshot or receipt<input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-xs" /></label>
      <button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">{saving ? "Submitting..." : "Submit top-up proof"}</button>
    </form>}{message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}</section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Top-up history</h2>{data.requests.length === 0 ? <p className="mt-2 text-sm text-slate-500">No top-ups submitted yet.</p> : <ul className="mt-2 divide-y">{data.requests.map((request) => <li key={request.id} className="flex justify-between gap-3 py-3 text-sm"><span>${Number(request.amount).toFixed(2)} · {request.payment_methods?.name ?? request.method ?? "Payment"}</span><span className="capitalize text-slate-500">{request.status}</span></li>)}</ul>}</section>
  </div>;
}
