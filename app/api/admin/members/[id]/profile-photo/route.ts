import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { id } = await params;
  const db = supabaseAdmin();
  const { data: member } = await db.from("members").select("profile_photo_url").eq("id", id).maybeSingle();
  const value = member?.profile_photo_url;
  if (!value) return NextResponse.json({ url: null });
  if (!value.startsWith("member-profiles/")) return NextResponse.json({ url: value });
  const { data } = await db.storage.from("member-profiles").createSignedUrl(value.slice("member-profiles/".length), 60 * 10);
  return NextResponse.json({ url: data?.signedUrl ?? null });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const { id } = await params;
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !allowed.has(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "Choose a JPG, PNG, or WebP image no larger than 5 MB." }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { data: member, error: memberError } = await db.from("members").select("id, profile_photo_url").eq("id", id).maybeSingle();
  if (memberError || !member) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${id}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await db.storage.from("member-profiles").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: "Unable to upload this profile picture." }, { status: 500 });
  const storagePath = `member-profiles/${path}`;
  const { error: updateError } = await db.from("members").update({ profile_photo_url: storagePath }).eq("id", id);
  if (updateError) {
    await db.storage.from("member-profiles").remove([path]);
    return NextResponse.json({ error: "The picture uploaded, but the member profile could not be updated." }, { status: 500 });
  }
  const oldPath = member.profile_photo_url?.startsWith("member-profiles/") ? member.profile_photo_url.slice("member-profiles/".length) : null;
  if (oldPath) await db.storage.from("member-profiles").remove([oldPath]);
  const { data } = await db.storage.from("member-profiles").createSignedUrl(path, 60 * 10);
  return NextResponse.json({ ok: true, url: data?.signedUrl ?? null });
}
