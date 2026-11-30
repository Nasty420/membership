import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";
import { hasRegistrationNumber, normalizeRegistrationNumber } from "@/lib/registrationNumber";

type Row = { fullName?: string; registrationNumber?: string; email?: string; joinDate?: string; status?: string };
const splitName = (name: string) => { const words = name.trim().split(/\s+/); return { first_name: words.shift() || null, last_name: words.join(" ") || null, display_name: name.trim() || null }; };

function generatedRegistrationNumber(used: Set<string>) {
  let value = "";
  do {
    value = `MEM-${new Date().getUTCFullYear()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  } while (used.has(normalizeRegistrationNumber(value)));
  used.add(normalizeRegistrationNumber(value));
  return value;
}

async function validate(rows: Row[]) {
  const preparedRows = rows.map((row) => ({ ...row, fullName: row.fullName?.trim() ?? "", registrationNumber: row.registrationNumber?.trim() ?? "" }));
  const used = new Set(preparedRows.map((row) => normalizeRegistrationNumber(row.registrationNumber)).filter(Boolean));
  preparedRows.forEach((row) => { if (!row.registrationNumber) row.registrationNumber = generatedRegistrationNumber(used); });
  const normalized = preparedRows.map((row) => normalizeRegistrationNumber(row.registrationNumber ?? ""));
  const seen = new Set<string>(); const errors: { row: number; reason: string }[] = [];
  normalized.forEach((value, index) => { if (!preparedRows[index].fullName?.trim()) errors.push({ row: index + 1, reason: "Full name is required." }); else if (!hasRegistrationNumber(preparedRows[index].registrationNumber ?? "")) errors.push({ row: index + 1, reason: "Registration number is invalid." }); else if (seen.has(value)) errors.push({ row: index + 1, reason: "Duplicate registration number in this batch." }); seen.add(value); });
  const db = supabaseAdmin(); const { data: existing } = normalized.length ? await db.from("members").select("registration_number_normalized").in("registration_number_normalized", normalized) : { data: [] };
  const existingSet = new Set((existing ?? []).map((item: any) => item.registration_number_normalized)); normalized.forEach((value, index) => { if (existingSet.has(value)) errors.push({ row: index + 1, reason: "Registration number already exists." }); });
  return { rows: preparedRows, errors, valid: preparedRows.filter((_, index) => !errors.some((error) => error.row === index + 1)) };
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const body = await request.json().catch(() => null); const rows: Row[] = Array.isArray(body?.rows) ? body.rows.slice(0, 1000) : [];
  if (!rows.length) return NextResponse.json({ error: "Add at least one member." }, { status: 400 });
  const checked = await validate(rows);
  if (body.mode !== "confirm") return NextResponse.json({ total: rows.length, ready: checked.valid.length, errors: checked.errors, rows: checked.rows }, { status: 200 });
  if (checked.errors.length) return NextResponse.json({ error: "Correct the highlighted rows before creating members.", errors: checked.errors }, { status: 400 });
  const db = supabaseAdmin();
  const defaults = body.defaults ?? {}; const validStatus = ["active", "inactive", "suspended", "archived"].includes(defaults.status) ? defaults.status : "active";
  const toInsert = checked.valid.map((row) => ({ registration_number: row.registrationNumber!.trim(), ...splitName(row.fullName!), email: row.email?.trim() || null, membership_start_date: row.joinDate || defaults.joinDate || null, status: row.status || validStatus, membership_level_id: defaults.membershipLevelId || null, position_id: defaults.positionId || null, branch_id: defaults.branchId || null, account_source: "bulk_import", managed_by_admin_id: admin.adminId, created_by: admin.adminId }));
  const { data: created, error } = await db.from("members").insert(toInsert).select("id"); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const memberIds = (created ?? []).map((member) => member.id);
  if (memberIds.length) {
    const work: PromiseLike<any>[] = [db.from("member_balances").insert(memberIds.map((member_id) => ({ member_id })))] as any;
    if (Array.isArray(defaults.benefitIds) && defaults.benefitIds.length) {
      work.push(db.from("member_benefits").insert(memberIds.flatMap((member_id) =>
        defaults.benefitIds.map((benefit_id: string) => ({ member_id, benefit_id, source: "direct", assigned_by: admin.adminId }))
      )));
    }
    if (Array.isArray(defaults.communityIds) && defaults.communityIds.length) {
      work.push(db.from("community_members").upsert(memberIds.flatMap((member_id) =>
        defaults.communityIds.map((community_id: string) => ({ member_id, community_id, status: "active" }))
      )));
    }
    if (Array.isArray(defaults.productIds) && defaults.productIds.length) {
      const { data: products } = await db.from("catalog_products").select("id, name, description, image_url").in("id", defaults.productIds);
      if (products?.length) {
        work.push(db.from("member_assets").insert(memberIds.flatMap((member_id) =>
          products.map((product: any) => ({ member_id, name: product.name, description: product.description, image_url: product.image_url, catalog_product_id: product.id, created_by: admin.adminId }))
        )));
      }
    }
    await Promise.all(work);
    await db.from("community_audit_log").insert({ action: "bulk_members_created", admin_id: admin.adminId, details: { count: memberIds.length, communityIds: defaults.communityIds ?? [] } });
  }
  return NextResponse.json({ ok: true, created: memberIds.length, failed: [] });
}
