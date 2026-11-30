"use client";
import { useEffect, useState } from "react";

type DepositData = { balance: { current_balance: number }; verifiedInitialDeposit: number; initialDepositTarget: number; extensionRequiredAmount: number; extensionDays: number; timezone: string; extensions: any[]; methods: any[]; requests: any[] };

export default function MembershipDepositSection() {
  const [data, setData] = useState<DepositData>({ balance: { current_balance: 0 }, verifiedInitialDeposit: 0, initialDepositTarget: 300, extensionRequiredAmount: 300, extensionDays: 7, timezone: "UTC", extensions: [], methods: [], requests: [] });
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState("");
  const [requestType, setRequestType] = useState("initial");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function load() {
    const response = await fetch("/api/dashboard/membership-deposit");
    const json = await response.json();
    if (response.ok) {
      setData(json);
      setAmount((current) => {
        if (current) return current;
        const verified = Number(json.verifiedInitialDeposit ?? 0);
        return Math.max(Number(json.initialDepositTarget ?? 300) - verified, 0) > 0 ? Math.max(Number(json.initialDepositTarget ?? 300) - verified, 0).toFixed(2) : Number(json.initialDepositTarget ?? 300).toFixed(2);
      });
    }
    else setMessage(json.error || "Could not load membership deposit details.");
  }
  useEffect(() => { void load(); }, []);
  const target = Number(data.initialDepositTarget) || 300;
  const verified = Number(data.verifiedInitialDeposit) || 0;
  const remaining = Math.max(target - verified, 0);
  const progress = Math.min(100, (verified / target) * 100);
  const selectedMethod = data.methods.find((item) => item.id === methodId);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!receipt || !methodId || !reference.trim()) return setMessage("Choose a bank or crypto method, add the reference, and attach proof.");
    setSaving(true); setMessage("");
    const form = new FormData();
    form.set("amount", amount); form.set("paymentMethodId", methodId); form.set("reference", reference); form.set("receipt", receipt); form.set("requestType", requestType);
    const response = await fetch("/api/dashboard/membership-deposit", { method: "POST", body: form });
    const json = await response.json(); setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not submit your deposit.");
    setAmount(""); setMethodId(""); setReference(""); setReceipt(null); setRequestType("initial"); setMessage("Deposit proof submitted. It remains pending until an administrator verifies the payment.");
    await load();
  }
  return <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-wide text-amber-800">Membership deposit</p><h2 className="mt-1 text-xl font-semibold text-slate-950">Initial membership deposit target: ${target.toFixed(2)}</h2><p className="mt-1 text-sm text-slate-600">This is a separate membership deposit balance. Payment proofs remain pending until an administrator verifies receipt.</p></div>
      <div className="min-w-40 rounded-lg bg-white p-3"><p className="text-xs text-slate-500">Membership deposit balance</p><p className="text-xl font-bold text-slate-950">${Number(data.balance.current_balance).toFixed(2)}</p></div>
    </div>
    <div className="mt-4"><div className="mb-1 flex flex-wrap justify-between gap-1 text-xs text-slate-600"><span>Initial deposit progress · {progress.toFixed(2)}%</span><span>Verified ${verified.toFixed(2)} / ${target.toFixed(2)} · Remaining ${remaining.toFixed(2)}</span></div><div className="h-2 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-600" style={{ width: `${progress}%` }} /></div></div>
    {data.methods.length === 0 ? <p className="mt-4 rounded-lg bg-white p-3 text-sm text-slate-600">Bank and crypto deposit methods are not available right now.</p> : <form onSubmit={submit} className="mt-4 grid gap-3 rounded-lg bg-white p-4 sm:grid-cols-2">
      <label className="text-sm font-medium text-slate-700">Deposit purpose<select value={requestType} onChange={(event) => { setRequestType(event.target.value); setAmount(event.target.value === "extension" ? data.extensionRequiredAmount.toFixed(2) : Math.max(target - verified, 0).toFixed(2)); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="initial">Initial deposit</option><option value="extension">7-day membership extension · ${data.extensionRequiredAmount.toFixed(2)}</option></select></label>
      <label className="text-sm font-medium text-slate-700">Deposit amount<input type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
      <label className="text-sm font-medium text-slate-700">Bank or crypto<select required value={methodId} onChange={(event) => setMethodId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">Select a payment method</option>{data.methods.map((item) => <option key={item.id} value={item.id}>{item.method_type === "crypto" ? "Crypto" : "Bank"} · {item.name}</option>)}</select></label>
      {selectedMethod && <div className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-sm"><b>{selectedMethod.name}</b>{selectedMethod.crypto_network && <p className="mt-1">Network: {selectedMethod.crypto_network}</p>}{selectedMethod.instructions && <p className="mt-1 whitespace-pre-wrap">{selectedMethod.instructions}</p>}{selectedMethod.payment_details && <p className="mt-1 whitespace-pre-wrap">{selectedMethod.payment_details}</p>}{selectedMethod.crypto_address && <p className="mt-1 break-all font-mono text-xs">{selectedMethod.crypto_address}</p>}{selectedMethod.payment_qr_code_url && <img src={selectedMethod.payment_qr_code_url} alt="Payment QR code" className="mt-2 h-32 w-32 rounded object-contain" />}</div>}
      <label className="text-sm font-medium text-slate-700">Payment reference<input required value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
      <label className="text-sm font-medium text-slate-700">Payment screenshot or receipt<input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-xs" /></label>
      <button disabled={saving} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">{saving ? "Submitting..." : "Submit membership deposit proof"}</button>
    </form>}
    {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
    {data.extensions.filter((extension) => extension.status === "approved" && extension.extended_deadline >= new Date().toISOString().slice(0, 10)).map((extension) => <div key={extension.id} className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4"><h3 className="font-semibold text-emerald-950">Membership extension approved</h3><p className="mt-1 text-sm text-emerald-900">Your membership deadline was extended by {extension.extension_days} days following payment verification.</p><p className="mt-2 text-sm">Original deadline: <b>{extension.original_deadline}</b> · Extended deadline: <b>{extension.extended_deadline}</b></p><a href="#membership-items" className="mt-2 inline-block text-sm font-medium text-emerald-800 underline">Review outstanding membership items</a></div>)}
    {data.requests.length > 0 && <div className="mt-4 rounded-lg bg-white p-3"><h3 className="text-sm font-semibold">Your membership deposits</h3><ul className="mt-2 divide-y text-sm">{data.requests.map((request) => <li key={request.id} className="flex justify-between gap-3 py-2"><span>{request.request_type === "extension" ? "Extension" : "Initial deposit"} · ${Number(request.amount).toFixed(2)} · {request.payment_methods?.name ?? "Payment"}</span><span className="capitalize text-slate-500">{request.status}</span></li>)}</ul></div>}
  </section>;
}
