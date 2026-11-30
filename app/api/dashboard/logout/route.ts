import { NextResponse } from "next/server";
import { destroyMemberSession } from "@/lib/session";

export async function POST() {
  await destroyMemberSession();
  return NextResponse.json({ ok: true });
}
