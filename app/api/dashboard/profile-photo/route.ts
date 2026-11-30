import { NextRequest, NextResponse } from "next/server";
import { getMemberSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase/server";

const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET() {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const db = supabaseAdmin(); const { data: member } = await db.from("members").select("profile_photo_url").eq("id", session.memberId).maybeSingle();
  const value = member?.profile_photo_url;
  if (!value) return NextResponse.json({ url: null });
  if (!value.startsWith("member-profiles/")) return NextResponse.json({ url: value });
  const { data } = await db.storage.from("member-profiles").createSignedUrl(value.slice("member-profiles/".length), 60 * 10);
  return NextResponse.json({ url: data?.signedUrl ?? null });
}

export async function POST(request: NextRequest) {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const form = await request.formData(); const file = form.get("file");
  if (!(file instanceof File) || !allowed.has(file.type) || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Use a JPG, PNG, or WebP image no larger than 5 MB." }, { status: 400 });
  const db = supabaseAdmin(); const { data: current } = await db.from("members").select("profile_photo_url").eq("id", session.memberId).single();
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"; const path = `${session.memberId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await db.storage.from("member-profiles").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });
  const stored = `member-profiles/${path}`; const { error } = await db.from("members").update({ profile_photo_url: stored }).eq("id", session.memberId);
  if (error) { await db.storage.from("member-profiles").remove([path]); return NextResponse.json({ error: error.message }, { status: 500 }); }
  if (current?.profile_photo_url?.startsWith("member-profiles/")) await db.storage.from("member-profiles").remove([current.profile_photo_url.slice("member-profiles/".length)]);
  const { data } = await db.storage.from("member-profiles").createSignedUrl(path, 60 * 10); return NextResponse.json({ ok: true, url: data?.signedUrl ?? null });
}

export async function DELETE() {
  const session = await getMemberSession(); if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const db = supabaseAdmin(); const { data: current } = await db.from("members").select("profile_photo_url").eq("id", session.memberId).single(); const { error } = await db.from("members").update({ profile_photo_url: null }).eq("id", session.memberId); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (current?.profile_photo_url?.startsWith("member-profiles/")) await db.storage.from("member-profiles").remove([current.profile_photo_url.slice("member-profiles/".length)]); return NextResponse.json({ ok: true });
}
