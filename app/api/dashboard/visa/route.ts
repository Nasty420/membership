import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

const maxDocumentBytes = 10 * 1024 * 1024;

export async function GET() {
  const member = await requireActiveMember(); if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const [destinations, applications] = await Promise.all([
    supabase.from("visa_destinations").select("id, country_code, country_name, support_information").eq("is_active", true).order("sort_order").order("country_name"),
    supabase.from("visa_applications").select("*, visa_destinations(country_name, country_code), visa_application_documents(id, title, uploaded_at)").eq("member_id", member.memberId).order("created_at", { ascending: false }),
  ]);
  const error = [destinations.error, applications.error].find(Boolean); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ destinations: destinations.data ?? [], applications: applications.data ?? [] });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember(); if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin(); const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData(); const applicationId = String(form.get("applicationId") ?? ""); const title = String(form.get("title") ?? "").trim(); const file = form.get("file");
    if (!applicationId || !title || !(file instanceof File) || file.size === 0 || file.size > maxDocumentBytes) return NextResponse.json({ error: "Application, title, and a document under 10 MB are required." }, { status: 400 });
    const { data: application } = await supabase.from("visa_applications").select("id, status").eq("id", applicationId).eq("member_id", member.memberId).maybeSingle();
    if (!application || ["approved", "rejected", "completed", "archived"].includes(application.status)) return NextResponse.json({ error: "This application cannot be changed." }, { status: 400 });
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_"); const path = `${member.memberId}/visa/${application.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("member-documents").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
    if (uploadError) return NextResponse.json({ error: "Could not upload document." }, { status: 500 });
    const { error } = await supabase.from("visa_application_documents").insert({ application_id: application.id, title, storage_path: path });
    if (error) { await supabase.storage.from("member-documents").remove([path]); return NextResponse.json({ error: error.message }, { status: 500 }); }
    return NextResponse.json({ ok: true });
  }
  const body = await req.json().catch(() => null); const action = body?.action;
  if (!["save", "submit"].includes(action) || typeof body.destinationId !== "string" || typeof body.purposeOfTravel !== "string" || !body.purposeOfTravel.trim()) return NextResponse.json({ error: "Destination and purpose of travel are required." }, { status: 400 });
  const { data: destination } = await supabase.from("visa_destinations").select("id").eq("id", body.destinationId).eq("is_active", true).maybeSingle();
  if (!destination) return NextResponse.json({ error: "Choose a supported destination." }, { status: 400 });
  const values = { member_id: member.memberId, destination_id: destination.id, purpose_of_travel: body.purposeOfTravel.trim(), intended_travel_date: typeof body.intendedTravelDate === "string" && body.intendedTravelDate ? body.intendedTravelDate : null, expected_duration_days: Number.isInteger(Number(body.expectedDurationDays)) && Number(body.expectedDurationDays) > 0 ? Number(body.expectedDurationDays) : null, passport_information: typeof body.passportInformation === "string" ? body.passportInformation.trim() || null : null, supporting_information: typeof body.supportingInformation === "string" ? body.supportingInformation.trim() || null : null, status: action === "submit" ? "submitted" : "draft", submitted_at: action === "submit" ? new Date().toISOString() : null };
  const { data, error } = await supabase.from("visa_applications").insert(values).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true, application: data });
}
