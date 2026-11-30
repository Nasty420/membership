export default function AdminLoading() {
  return <main className="p-8"><div className="animate-pulse space-y-5"><div className="h-8 w-64 rounded bg-slate-200" /><div className="grid gap-5 lg:grid-cols-2">{[1,2,3,4].map((item) => <div key={item} className="h-56 rounded-xl bg-slate-100" />)}</div></div></main>;
}
