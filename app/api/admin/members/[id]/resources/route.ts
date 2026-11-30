import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("benefits").select("id, name, description").order("name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ benefits: data ?? [] });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { id } = await params;
  const contentType = req.headers.get("content-type") ?? "";
  const supabase = supabaseAdmin();

  const { data: member } = await supabase.from("members").select("id").eq("id", id).maybeSingle();
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const title = typeof form.get("title") === "string" ? String(form.get("title")).trim() : "";
    const availableToMember = form.get("availableToMember") === "true";
    if (!(file instanceof File) || !title) return NextResponse.json({ error: "A document title and file are required." }, { status: 400 });
    if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) return NextResponse.json({ error: "Documents must be between 1 byte and 10 MB." }, { status: 400 });
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("member-documents").upload(storagePath, file, { contentType: file.type || "application/octet-stream", upsert: false });
    if (uploadError) return NextResponse.json({ error: `Document upload failed: ${uploadError.message}` }, { status: 500 });
    const { error: recordError } = await supabase.from("member_documents").insert({ member_id: id, title, storage_path: storagePath, available_to_member: availableToMember, uploaded_by: admin.adminId });
    if (recordError) { await supabase.storage.from("member-documents").remove([storagePath]); return NextResponse.json({ error: recordError.message }, { status: 500 }); }
    return NextResponse.json({ ok: true });
  }

  const body = await req.json().catch(() => null);
  if (body?.action === "assignBenefit") {
    if (typeof body.benefitId !== "string") return NextResponse.json({ error: "Select a benefit." }, { status: 400 });
    const { error } = await supabase.from("member_benefits").insert({ member_id: id, benefit_id: body.benefitId, source: "direct", assigned_by: admin.adminId });
    if (error) return NextResponse.json({ error: error.code === "23505" ? "This benefit is already assigned." : error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body?.action === "addAsset") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return NextResponse.json({ error: "Asset name is required." }, { status: 400 });
    const { error } = await supabase.from("member_assets").insert({ member_id: id, name, description: typeof body.description === "string" ? body.description.trim() || null : null, image_url: typeof body.imageUrl === "string" ? body.imageUrl.trim() || null : null, reference_number: typeof body.referenceNumber === "string" ? body.referenceNumber.trim() || null : null, file_url: typeof body.fileUrl === "string" ? body.fileUrl.trim() || null : null, expiration_date: typeof body.expirationDate === "string" ? body.expirationDate || null : null, status: body.status === "revoked" || body.status === "expired" ? body.status : "active", created_by: admin.adminId });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unsupported resource action." }, { status: 400 });
}
