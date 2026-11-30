import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getMemberSession } from "@/lib/session";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getMemberSession();
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id } = await params;
  const supabase = supabaseAdmin();

  const { data: doc, error } = await supabase
    .from("member_documents")
    .select("id, storage_path, member_id, available_to_member")
    .eq("id", id)
    .single();

  // Ownership check happens server-side against the session's memberId —
  // never trust a member_id passed from the client.
  if (error || !doc || doc.member_id !== session.memberId || !doc.available_to_member) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from("member-documents")
    .createSignedUrl(doc.storage_path, 60); // 60-second link

  if (signError || !signed) {
    return NextResponse.json({ error: "Could not generate download link." }, { status: 500 });
  }

  return NextResponse.json({ url: signed.signedUrl });
}
