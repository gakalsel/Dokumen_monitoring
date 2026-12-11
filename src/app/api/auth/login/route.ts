import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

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

  const res = NextResponse.json({ karyawan: data });
  res.cookies.set("nrp", data.nrp, {
    httpOnly: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    sameSite: "lax",
  });
  return res;
}
