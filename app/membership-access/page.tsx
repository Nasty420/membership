"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import {
  clearRememberedAccounts,
  forgetAccount,
  readRememberedAccounts,
  rememberAccount,
  type RememberedAccount,
} from "@/lib/rememberedAccounts";

export default function MembershipAccessPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<RememberedAccount[]>([]);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [selected, setSelected] = useState<RememberedAccount | null>(null);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => setAccounts(readRememberedAccounts()), []);

  function useAccount(account: RememberedAccount) {
    setSelected(account);
    setRegistrationNumber(account.registrationNumber);
    setRemember(true);
  }

  function forget(reg: string) {
    forgetAccount(reg);
    setAccounts(readRememberedAccounts());
    if (selected?.registrationNumber === reg) {
      setSelected(null);
      setRegistrationNumber("");
      setRemember(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/membership-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationNumber, remember }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        return;
      }
      if (remember && data.account) {
        rememberAccount({ ...data.account, lastUsedAt: new Date().toISOString() });
      }
      router.push(data.redirectTo || "/dashboard");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicSiteShell>
      <section className="relative flex flex-1 overflow-hidden bg-slate-950 px-5 py-14 lg:px-8 lg:py-20">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(14,165,233,.24),transparent_28rem),radial-gradient(circle_at_88%_80%,rgba(37,99,235,.25),transparent_25rem)]" />
        <div className="relative mx-auto grid w-full max-w-7xl overflow-hidden rounded-[2rem] border border-white/10 bg-white/5 shadow-2xl lg:grid-cols-[1.05fr_.95fr]">
          <div className="p-8 text-white sm:p-12 lg:p-16">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">Member access</p>
            <h1 className="mt-6 max-w-lg text-4xl font-bold tracking-tight sm:text-5xl">
              Everything about your membership, within reach.
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-slate-300">
              Sign in securely to view your profile, documents, benefits, balances, and organization announcements.
            </p>
            <div className="mt-12 space-y-4">
              <AccessPoint title="Protected sign-in" text="Remembered accounts still require your password or PIN." />
              <AccessPoint title="Simple to use" text="Sign in with the registration number issued by your organization." />
              <AccessPoint title="Here when you need it" text="Contact your administrator if your account is inactive." />
            </div>
          </div>

          <div className="min-w-0 bg-white p-7 sm:p-12 lg:p-16">
            <div className="mx-auto min-w-0 max-w-md">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-100 text-lg font-black text-sky-800">MP</div>
              <p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-sky-700">Welcome back</p>
              <h2 className="mt-3 break-words text-3xl font-bold tracking-tight text-slate-950">
                {accounts.length ? "Choose an account" : "Access your account"}
              </h2>

              {accounts.length > 0 && !selected && (
                <>
                  <div className="mt-5 space-y-3">
                    {accounts.map((account) => (
                      <article
                        key={account.registrationNumber}
                        className="grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 p-3"
                      >
                        <div className="row-span-2 grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-sky-100 font-bold text-sky-800">
                          {account.profilePhotoUrl ? (
                            <img src={account.profilePhotoUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            account.displayName.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{account.displayName}</p>
                          <p className="break-all text-xs leading-5 text-slate-500">
                            Registration · ******{account.registrationNumber.slice(-4)}
                          </p>
                        </div>
                        <div className="col-start-2 flex min-w-0 flex-wrap items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => useAccount(account)}
                            className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-semibold text-white"
                          >
                            Continue
                          </button>
                          <button
                            type="button"
                            onClick={() => forget(account.registrationNumber)}
                            aria-label={`Forget ${account.displayName}`}
                            className="px-1 py-2 text-xs text-slate-500"
                          >
                            Forget
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        clearRememberedAccounts();
                        setAccounts([]);
                      }}
                      className="text-xs text-slate-500 underline"
                    >
                      Clear remembered accounts
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelected({ registrationNumber: "", displayName: "", profilePhotoUrl: null, lastUsedAt: "" })}
                      className="text-xs text-sky-700 underline"
                    >
                      Use a different registration number
                    </button>
                  </div>
                </>
              )}

              {(accounts.length === 0 || selected) && (
                <form onSubmit={handleSubmit} className="mt-4 min-w-0">
                  <p className="break-words text-sm leading-6 text-slate-600">
                    {selected?.registrationNumber
                      ? `Sign in to ${selected.displayName}. You will still need your password or PIN.`
                      : "Enter your registration number. If you have set a password or PIN, you will verify it on the next screen."}
                  </p>
                  <label className="mt-6 block min-w-0 text-sm font-bold text-slate-800">
                    Registration number
                    <input
                      value={registrationNumber}
                      onChange={(event) => {
                        setRegistrationNumber(event.target.value);
                        setSelected(null);
                      }}
                      autoComplete="username"
                      placeholder="REG-000123"
                      required
                      className="mt-2.5 box-border block w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 pr-12 text-sm font-semibold uppercase tracking-normal text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                    />
                  </label>
                  <label className="mt-4 flex items-start gap-2 text-sm text-slate-600">
                    <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="mt-1" />
                    <span>Remember this account on this device</span>
                  </label>
                  {error && <p role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                  <button
                    type="submit"
                    disabled={loading}
                    className="mt-6 w-full rounded-xl bg-slate-950 py-3.5 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {loading ? "Checking your account..." : "Continue securely →"}
                  </button>
                  {selected && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        setRegistrationNumber("");
                      }}
                      className="mt-4 w-full text-sm text-sky-700"
                    >
                      Back to account list
                    </button>
                  )}
                  <p className="mt-6 text-center text-xs leading-5 text-slate-500">
                    Do not have a registration number? Contact your organization administration.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}

function AccessPoint({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex gap-4">
      <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sky-400 text-[10px] font-black text-slate-950">✓</span>
      <div>
        <p className="font-bold">{title}</p>
        <p className="mt-1 text-sm leading-6 text-slate-400">{text}</p>
      </div>
    </div>
  );
}
