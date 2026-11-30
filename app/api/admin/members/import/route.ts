import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/adminAuth";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

// Expected columns (header row, order-independent):
// Registration Number, First Name, Last Name, Email, Phone,
// Membership Level, Position, Branch, Join Date, Status
const REQUIRED_COLUMNS = ["Registration Number", "First Name", "Last Name"];
const VALID_STATUSES = new Set(["active", "inactive", "suspended", "archived"]);

type LookupMaps = {
  levels: Map<string, string>;
  positions: Map<string, string>;
  branches: Map<string, string>;
};

const normalizeName = (value: string) => value.trim().toLocaleLowerCase();

async function loadLookupMaps(): Promise<LookupMaps> {
  const supabase = supabaseAdmin();
  const [{ data: levels }, { data: positions }, { data: branches }] = await Promise.all([
    supabase.from("membership_levels").select("id, name"),
    supabase.from("positions").select("id, name"),
    supabase.from("branches").select("id, name"),
  ]);
  const toMap = (items: { id: string; name: string }[] | null) =>
    new Map((items ?? []).map((item) => [normalizeName(item.name), item.id]));
  return { levels: toMap(levels), positions: toMap(positions), branches: toMap(branches) };
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h.trim()] = (cells[i] ?? "").trim()));
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

async function validateRows(rows: Record<string, string>[]) {
  const supabase = supabaseAdmin();
  const missingRequired: number[] = [];
  const seen = new Set<string>();
  const duplicatesInFile: number[] = [];
  const invalidReferences: number[] = [];
  const regNumbers: string[] = [];

  rows.forEach((row, i) => {
    const regNumber = row["Registration Number"];
    if (!hasRegistrationNumber(regNumber) || !row["First Name"] || !row["Last Name"]) {
      missingRequired.push(i);
      return;
    }
    const normalizedRegistrationNumber = normalizeRegistrationNumber(regNumber);
    if (seen.has(normalizedRegistrationNumber)) {
      duplicatesInFile.push(i);
    }
    seen.add(normalizedRegistrationNumber);
    regNumbers.push(normalizedRegistrationNumber);
  });

  const [lookupMaps, existingResult] = await Promise.all([
    loadLookupMaps(),
    regNumbers.length > 0
      ? supabase.from("members").select("registration_number_normalized").in("registration_number_normalized", regNumbers)
      : Promise.resolve({ data: [] as { registration_number_normalized: string }[] }),
  ]);
  const existingRegNumbers = new Set((existingResult.data ?? []).map((row) => row.registration_number_normalized));

  rows.forEach((row, index) => {
    const level = row["Membership Level"];
    const position = row["Position"];
    const branch = row["Branch"];
    const status = row["Status"]?.toLocaleLowerCase();
    const joinDate = row["Join Date"];
    if (
      (level && !lookupMaps.levels.has(normalizeName(level))) ||
      (position && !lookupMaps.positions.has(normalizeName(position))) ||
      (branch && !lookupMaps.branches.has(normalizeName(branch))) ||
      (status && !VALID_STATUSES.has(status)) ||
      (joinDate && Number.isNaN(Date.parse(joinDate)))
    ) {
      invalidReferences.push(index);
    }
  });

  const alreadyExists = rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => existingRegNumbers.has(normalizeRegistrationNumber(row["Registration Number"])))
    .map(({ i }) => i);

  const validRows = rows.filter(
    (_, i) =>
      !missingRequired.includes(i) &&
      !duplicatesInFile.includes(i) &&
      !alreadyExists.includes(i) &&
      !invalidReferences.includes(i)
  );

  return { missingRequired, duplicatesInFile, alreadyExists, invalidReferences, validRows, lookupMaps };
}

// ---------------------------------------------------------------------------
// POST body: { csv: string, mode: "preview" | "confirm" }
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const csvText = body?.csv;
  const mode = body?.mode === "confirm" ? "confirm" : "preview";

  if (typeof csvText !== "string" || csvText.trim().length === 0) {
    return NextResponse.json({ error: "No CSV data provided." }, { status: 400 });
  }

  const rows = parseCsv(csvText);
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const missingColumns = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  if (missingColumns.length > 0) {
    return NextResponse.json({ error: `Missing required columns: ${missingColumns.join(", ")}` }, { status: 400 });
  }

  const { missingRequired, duplicatesInFile, alreadyExists, invalidReferences, validRows, lookupMaps } = await validateRows(rows);

  if (mode === "preview") {
    return NextResponse.json({
      totalRows: rows.length,
      readyToImport: validRows.length,
      missingRequiredCount: missingRequired.length,
      duplicatesInFileCount: duplicatesInFile.length,
      alreadyExistsCount: alreadyExists.length,
      invalidReferenceCount: invalidReferences.length,
      summary: `${validRows.length} members ready to import. ${duplicatesInFile.length + alreadyExists.length} duplicate registration numbers. ${missingRequired.length} records missing required information. ${invalidReferences.length} records have invalid membership data.`,
    });
  }

  // mode === "confirm"
  const supabase = supabaseAdmin();
  const toInsert = validRows.map((row) => ({
    registration_number: row["Registration Number"],
    first_name: row["First Name"] || null,
    last_name: row["Last Name"] || null,
    email: row["Email"] || null,
    phone: row["Phone"] || null,
    status: (row["Status"] || "active").toLowerCase(),
    membership_level_id: row["Membership Level"]
      ? lookupMaps.levels.get(normalizeName(row["Membership Level"])) ?? null
      : null,
    position_id: row["Position"] ? lookupMaps.positions.get(normalizeName(row["Position"])) ?? null : null,
    branch_id: row["Branch"] ? lookupMaps.branches.get(normalizeName(row["Branch"])) ?? null : null,
    membership_start_date: row["Join Date"] || null,
    // Membership Level / Position / Branch here are names from the CSV;
    // resolving them to IDs requires the lookup tables to already contain
    // matching entries — admins should create levels/positions/branches
    // first, or extend this with a name->id resolution pass.
    created_by: admin.adminId,
  }));

  const { data: inserted, error } = await supabase.from("members").insert(toInsert).select("id, registration_number");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (inserted && inserted.length > 0) {
    await supabase.from("member_balances").insert(inserted.map((m) => ({ member_id: m.id })));
  }

  return NextResponse.json({ ok: true, imported: inserted?.length ?? 0 });
}
