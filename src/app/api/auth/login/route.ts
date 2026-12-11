import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { signSession, SESSION_COOKIE, LEGACY_COOKIE, sessionCookieOptions } from "@/lib/session";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const nrp = String(body?.nrp ?? "").trim();
  if (!nrp) {
    return NextResponse.json({ error: "NRP wajib diisi" }, { status: 400 });
  }
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("karyawan")
    .select("*")
    .eq("nrp", nrp)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "NRP tidak terdaftar" }, { status: 404 });
  }

  const signed = await signSession(data.nrp);
  if (!signed) {
    return NextResponse.json(
      { error: "Server belum dikonfigurasi (SESSION_SECRET hilang)" },
      { status: 500 }
    );
  }

  const res = NextResponse.json({ karyawan: data });
  const opts = sessionCookieOptions();
  res.cookies.set(SESSION_COOKIE, signed, opts);
  // Bersihkan cookie lama tak-tertanda jika masih ada
  res.cookies.set(LEGACY_COOKIE, "", { ...opts, maxAge: 0 });
  return res;
}
