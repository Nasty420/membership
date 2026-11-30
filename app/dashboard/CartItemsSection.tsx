"use client";

import { useEffect, useMemo, useState } from "react";

type CommerceData = { products: any[]; methods: any[]; checkouts: any[] };
type DepositPurchaseData = { balance: number; requests: any[] };

export default function CartItemsSection({ ownedProductIds }: { ownedProductIds: string[] }) {
  const [data, setData] = useState<CommerceData>({ products: [], methods: [], checkouts: [] });
  const [depositData, setDepositData] = useState<DepositPurchaseData>({ balance: 0, requests: [] });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [category, setCategory] = useState<"crypto" | "bank" | null>(null);
  const [method, setMethod] = useState<any | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [commerceResponse, depositResponse] = await Promise.all([
      fetch("/api/dashboard/commerce"),
      fetch("/api/dashboard/deposit-purchases"),
    ]);
    const [commerce, deposits] = await Promise.all([commerceResponse.json(), depositResponse.json()]);
    if (commerceResponse.ok) setData(commerce);
    else setMessage(commerce.error || "Could not load items.");
    if (depositResponse.ok) setDepositData({ balance: deposits.balance, requests: deposits.requests ?? [] });
    else setMessage(deposits.error || "Could not load your initial deposit balance.");
  }

  useEffect(() => { void load(); }, []);

  const owned = new Set(ownedProductIds);
  const lines = useMemo(
    () => data.products.filter((product) => cart[product.id]).map((product) => ({ product, quantity: cart[product.id] })),
    [data.products, cart],
  );
  const total = lines.reduce((sum, line) => sum + Number(line.product.price) * line.quantity, 0);
  const availableMethods = data.methods.filter((item) => category === "crypto" ? item.method_type === "crypto" : item.method_type === "bank_transfer");

  const add = (id: string) => setCart((current) => ({
    ...current,
    [id]: Math.min((current[id] ?? 0) + 1, data.products.find((product) => product.id === id)?.available_quantity ?? Number.MAX_SAFE_INTEGER),
  }));

  const change = (id: string, quantity: number) => setCart((current) => {
    const next = { ...current };
    if (quantity < 1) delete next[id];
    else next[id] = Math.min(quantity, data.products.find((product) => product.id === id)?.available_quantity ?? quantity);
    return next;
  });

  async function requestWithDeposit() {
    if (!lines.length) return;
    setSaving(true);
    setMessage(null);
    const response = await fetch("/api/dashboard/deposit-purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: lines.map(({ product, quantity }) => ({ productId: product.id, quantity })) }),
    });
    const json = await response.json();
    setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not submit this purchase request.");
    setCart({});
    setCategory(null);
    setMethod(null);
    setMessage("Purchase request submitted. Your initial deposit will be charged after admin approval.");
    await load();
  }

  async function submitPaymentProof(event: React.FormEvent) {
    event.preventDefault();
    if (!method || !receipt || !reference.trim()) return setMessage("Choose a payment method, reference, and receipt.");
    setSaving(true);
    setMessage(null);
    const form = new FormData();
    form.set("cartItems", JSON.stringify(lines.map(({ product, quantity }) => ({ productId: product.id, quantity }))));
    form.set("paymentMethodId", method.id);
    form.set("reference", reference);
    form.set("receipt", receipt);
    const response = await fetch("/api/dashboard/commerce", { method: "POST", body: form });
    const json = await response.json();
    setSaving(false);
    if (!response.ok) return setMessage(json.error || "Could not submit this cart payment.");
    setCart({});
    setCategory(null);
    setMethod(null);
    setReference("");
    setReceipt(null);
    setMessage("One payment proof was submitted for your full cart.");
    await load();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Official items</h2>
        <p className="mt-1 text-sm text-slate-500">Add all the items you want to your cart, then choose how you want to pay.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.products.map((product) => (
            <article key={product.id} className="min-w-0 rounded-xl border border-slate-200 p-4">
              {product.image_url && <img src={product.image_url} alt={product.name} className="mb-3 h-32 w-full rounded-lg object-cover" />}
              <p className="break-words font-semibold text-slate-900">{product.name}</p>
              <p className="mt-1 text-sm text-slate-600">{product.description}</p>
              <p className="mt-3 font-semibold">${Number(product.price).toFixed(2)}</p>
              {owned.has(product.id) ? (
                <p className="mt-3 text-sm font-bold text-emerald-700">Owned</p>
              ) : (
                <button
                  type="button"
                  onClick={() => add(product.id)}
                  disabled={product.available_quantity === 0}
                  className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {cart[product.id] ? "Added to cart" : "Add to cart"}
                </button>
              )}
            </article>
          ))}
        </div>
      </section>

      {(lines.length > 0 || depositData.requests.length > 0) && (
        <section className="rounded-xl border border-sky-200 bg-sky-50 p-5">
          <h2 className="font-semibold text-slate-900">Your cart</h2>
          {lines.length > 0 ? (
            <>
              <div className="mt-3 space-y-2">
                {lines.map(({ product, quantity }) => (
                  <div key={product.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words">{product.name} · ${Number(product.price).toFixed(2)}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <button type="button" onClick={() => change(product.id, quantity - 1)} className="rounded border px-2" aria-label={`Remove one ${product.name}`}>−</button>
                      <b>{quantity}</b>
                      <button type="button" onClick={() => change(product.id, quantity + 1)} className="rounded border px-2" aria-label={`Add one ${product.name}`}>+</button>
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-4 font-semibold text-slate-900">Total: ${total.toFixed(2)}</p>
              <div className="mt-4">
                <p className="text-sm font-medium text-slate-700">Choose a payment method</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={requestWithDeposit}
                    disabled={saving || total > depositData.balance}
                    className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Initial deposit · ${depositData.balance.toFixed(2)} available
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCategory("crypto"); setMethod(null); }}
                    disabled={!data.methods.some((item) => item.method_type === "crypto")}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Crypto
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCategory("bank"); setMethod(null); }}
                    disabled={!data.methods.some((item) => item.method_type === "bank_transfer")}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"
                  >
                    Bank
                  </button>
                </div>
                {total > depositData.balance && <p className="mt-2 text-xs text-amber-700">Your cart total is above the available initial deposit balance.</p>}
              </div>
              {category && !method && (
                <div className="mt-4">
                  <button type="button" onClick={() => setCategory(null)} className="text-sm text-sky-700">← Payment methods</button>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {availableMethods.map((item) => (
                      <button key={item.id} type="button" onClick={() => setMethod(item)} className="rounded-lg border border-slate-200 bg-white p-3 text-left text-sm">
                        <b>{item.name}</b>
                        {item.crypto_network && <span className="block text-xs text-slate-500">{item.crypto_network}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {category && method && (
                <form onSubmit={submitPaymentProof} className="mt-4 space-y-3">
                  <div className="rounded-lg bg-white p-3 text-sm">
                    <b>{method.name}</b>
                    {method.instructions && <p className="mt-2 whitespace-pre-wrap">{method.instructions}</p>}
                    {method.payment_details && <p className="mt-2 whitespace-pre-wrap">{method.payment_details}</p>}
                    {method.crypto_address && <p className="mt-2 break-all font-mono text-xs">{method.crypto_address}</p>}
                  </div>
                  <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Payment or transaction reference" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} className="text-sm" />
                  <button disabled={saving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white">{saving ? "Submitting..." : "Submit one payment proof"}</button>
                </form>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-600">Your cart is empty. These are your recent deposit purchase requests.</p>
          )}

          {depositData.requests.length > 0 && (
            <div className="mt-5 border-t border-sky-100 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">Deposit purchase requests</h3>
              <ul className="mt-2 space-y-2">
                {depositData.requests.map((request) => (
                  <li key={request.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-100 bg-white p-3 text-sm">
                    <span className="min-w-0 break-words text-slate-700">
                      {(request.items ?? []).map((item: any) => `${item.name} × ${item.quantity}`).join(", ")}
                      <span className="mt-1 block text-xs text-slate-400">{new Date(request.requested_at).toLocaleString()}</span>
                      {request.admin_notes && <span className="mt-1 block text-xs text-slate-500">Admin note: {request.admin_notes}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <b>${Number(request.total_amount).toFixed(2)}</b>
                      <span className={`mt-1 block text-xs font-medium capitalize ${request.status === "approved" ? "text-emerald-700" : request.status === "rejected" ? "text-red-700" : "text-amber-700"}`}>{request.status}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {data.checkouts.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Cart payments</h2>
          {data.checkouts.map((checkout) => (
            <div key={checkout.id} className="mt-3 rounded-lg border p-3 text-sm">
              <b>${Number(checkout.total_amount).toFixed(2)}</b>
              <span className="ml-2 capitalize text-slate-500">{checkout.status.replace(/_/g, " ")}</span>
              <p className="mt-1 text-slate-600">{checkout.product_orders?.map((order: any) => `${order.catalog_products?.name} × ${order.quantity}`).join(", ")}</p>
            </div>
          ))}
        </section>
      )}
      {message && <p className="text-sm text-slate-600" role="status">{message}</p>}
    </div>
  );
}
