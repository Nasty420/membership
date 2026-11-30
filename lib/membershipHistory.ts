type HistoryRow = { change_type: string; old_value: string | null; new_value: string | null; [key: string]: unknown };

export async function withMembershipHistoryLabels(supabase: any, history: HistoryRow[]) {
  const idsFor = (changeType: string) => [...new Set(history.filter((row) => row.change_type === changeType).flatMap((row) => [row.old_value, row.new_value]).filter((value): value is string => Boolean(value)))];
  const [levels, positions, branches] = await Promise.all([
    idsFor("level").length ? supabase.from("membership_levels").select("id, name").in("id", idsFor("level")) : Promise.resolve({ data: [] }),
    idsFor("position").length ? supabase.from("positions").select("id, name").in("id", idsFor("position")) : Promise.resolve({ data: [] }),
    idsFor("branch").length ? supabase.from("branches").select("id, name").in("id", idsFor("branch")) : Promise.resolve({ data: [] }),
  ]);
  const names = new Map<string, string>();
  for (const row of [...(levels.data ?? []), ...(positions.data ?? []), ...(branches.data ?? [])]) names.set(row.id, row.name);
  return history.map((row) => ({ ...row, old_label: row.old_value ? names.get(row.old_value) ?? row.old_value : null, new_label: row.new_value ? names.get(row.new_value) ?? row.new_value : null }));
}
