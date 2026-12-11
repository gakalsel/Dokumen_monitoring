import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const store = await cookies();
  const nrp = store.get("nrp")?.value?.trim();
  if (!nrp) return NextResponse.json({ karyawan: null }, { status: 401 });
  const supabase = supabaseAdmin();
  const { data } = await supabase.from("karyawan").select("*").eq("nrp", nrp).single();
  if (!data) return NextResponse.json({ karyawan: null }, { status: 401 });
  return NextResponse.json({ karyawan: data });
}
