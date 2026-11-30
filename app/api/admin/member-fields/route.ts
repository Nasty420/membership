import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/adminAuth";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("member_field_definitions").select("*").order("sort_order");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ fields: data });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const label = body?.label?.trim();
  if (!label) return NextResponse.json({ error: "Field label is required." }, { status: 400 });
  const validTypes = ["text", "number", "date", "boolean", "select", "textarea"];
  const fieldType = validTypes.includes(body?.fieldType) ? body.fieldType : "text";
  const selectOptions = Array.isArray(body?.selectOptions)
    ? body.selectOptions.filter((option: unknown) => typeof option === "string" && option.trim()).map((option: string) => option.trim())
    : [];
  if (fieldType === "select" && selectOptions.length === 0) {
    return NextResponse.json({ error: "Add at least one option for a select field." }, { status: 400 });
  }

  const fieldKey = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("member_field_definitions")
    .insert({
      field_key: fieldKey,
      label,
      field_type: fieldType,
      select_options: fieldType === "select" ? selectOptions : null,
      is_required: !!body.isRequired,
      visible_on_dashboard: !!body.visibleOnDashboard,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "A field with this name already exists." }, { status: 409 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, field: data });
}
