export default function Loading() {
  return <main className="min-h-screen bg-slate-50 p-6 sm:p-10"><div className="mx-auto max-w-7xl animate-pulse space-y-6"><div className="h-12 w-56 rounded-xl bg-slate-200" /><div className="grid gap-5 md:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-48 rounded-2xl bg-white shadow-sm" />)}</div></div></main>;
}
