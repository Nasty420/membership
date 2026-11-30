import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Lookup data used by member create/edit workflows. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const supabase = supabaseAdmin();
  const [{ data: levels }, { data: positions }, { data: branches }, { data: customFields }, { data: benefits }, { data: products }, { data: communities }] = await Promise.all([
    supabase.from("membership_levels").select("id, name").order("sort_order").order("name"),
    supabase.from("positions").select("id, name").order("sort_order").order("name"),
    supabase.from("branches").select("id, name").order("name"),
    supabase.from("member_field_definitions").select("id, label, field_type, select_options, is_required").order("sort_order"),
    supabase.from("benefits").select("id, name").order("name"),
    supabase.from("catalog_products").select("id, name, description").order("name"),
    supabase.from("communities").select("id, name").eq("status", "active").order("name"),
  ]);

  return NextResponse.json({
    levels: levels ?? [],
    positions: positions ?? [],
    branches: branches ?? [],
    customFields: customFields ?? [],
    benefits: benefits ?? [],
    products: products ?? [],
    communities: communities ?? [],
  });
}
