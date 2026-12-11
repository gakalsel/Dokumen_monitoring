import { NextResponse } from "next/server";
import { SESSION_COOKIE, LEGACY_COOKIE, sessionCookieOptions } from "@/lib/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  const opts = { ...sessionCookieOptions(), maxAge: 0 };
  res.cookies.set(SESSION_COOKIE, "", opts);
  res.cookies.set(LEGACY_COOKIE, "", opts);
  return res;
}
