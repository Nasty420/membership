"use client";

export default function MembershipItemPurchaseReview({ requests, onResolve }: { requests: any[]; onResolve: (requestId: string, resolution: "approved" | "rejected", notes?: string) => void }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-5">
    <h2 className="font-semibold text-slate-900">Initial deposit purchase requests <span className="text-sm font-normal text-slate-400">({requests.length} pending)</span></h2>
    <p className="mt-1 text-sm text-slate-500">Approval debits the member’s deposit balance, records the purchase and adds the purchased items to their account.</p>
    <div className="mt-4 space-y-3">{requests.length === 0 ? <p className="text-sm text-slate-500">No deposit purchases are awaiting review.</p> : requests.map((request) => <article key={request.id} className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="break-words font-medium text-slate-900">{request.members?.registration_number} · {request.members?.first_name} {request.members?.last_name}</p><ul className="mt-2 space-y-1 text-sm text-slate-600">{(request.items ?? []).map((item: any) => <li key={item.product_id}>{item.name} × {item.quantity} · ${Number(item.unit_price).toFixed(2)} each</li>)}</ul><p className="mt-2 text-xs text-slate-400">Requested {new Date(request.requested_at).toLocaleString()}</p></div><b className="shrink-0 text-slate-900">${Number(request.total_amount).toFixed(2)}</b></div>
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => onResolve(request.id, "approved")} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">Approve and debit deposit</button><button type="button" onClick={() => { const reason = window.prompt("Reason for rejection"); if (reason?.trim()) onResolve(request.id, "rejected", reason.trim()); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700">Reject</button></div>
    </article>)}</div>
  </section>;
}
