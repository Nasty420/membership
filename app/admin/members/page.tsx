"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function AdminMembersPage() {
  const [q, setQ] = useState("");
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  async function load(query = "") {
    setLoading(true);
    const res = await fetch(`/api/admin/members${query ? `?q=${encodeURIComponent(query)}` : ""}`);
    const json = await res.json();
    setMembers(json.members ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <main className="w-full max-w-none p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900">Members</h1>
        <div className="flex gap-2">
          <Link href="/admin/members/import" className="text-sm text-slate-600 underline">
            Import Members
          </Link>
          <Link
            href="/admin/members/add"
            className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800"
          >
            + Add Member
          </Link>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          load(q);
        }}
        className="mb-4"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by registration number, name, email, phone..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </form>

      {loading ? (
        <p className="text-sm text-slate-400">Loading...</p>
      ) : (
        <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[680px] table-fixed text-xs sm:text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="w-[15%] px-3 py-3">Registration #</th>
              <th className="w-[20%] px-3 py-3">Name</th>
              <th className="w-[16%] px-3 py-3">Level</th>
              <th className="w-[16%] px-3 py-3">Position</th>
              <th className="w-[12%] px-3 py-3">Status</th>
              <th className="w-[21%] px-3 py-3">Last sign-in</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="truncate px-3 py-2.5">
                  <Link href={`/admin/members/${m.id}`} className="block truncate font-medium text-slate-900 underline">
                    {m.registration_number}
                  </Link>
                </td>
                <td className="truncate px-3 py-2.5" title={`${m.first_name} ${m.last_name}`}>
                  {m.first_name} {m.last_name}
                </td>
                <td className="truncate px-3 py-2.5">{m.membership_levels?.name ?? "—"}</td>
                <td className="truncate px-3 py-2.5">{m.positions?.name ?? "—"}</td>
                <td className="truncate px-3 py-2.5 capitalize">{m.status}</td>
                <td className="px-3 py-2.5 text-xs leading-4 text-slate-600"><span className="block truncate">{m.last_sign_in_at ? new Date(m.last_sign_in_at).toLocaleString() : "Never"}</span></td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  No members found.
                </td>
              </tr>
            )}
          </tbody>
        </table></div>
      )}
    </main>
  );
}
