import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSessionNrp } from "@/lib/session";

export async function GET() {
  const nrp = await getSessionNrp();
  if (!nrp) return NextResponse.json({ karyawan: null }, { status: 401 });
  const supabase = supabaseAdmin();
  const { data } = await supabase.from("karyawan").select("*").eq("nrp", nrp).single();
  if (!data) return NextResponse.json({ karyawan: null }, { status: 401 });
  return NextResponse.json({ karyawan: data });
}
