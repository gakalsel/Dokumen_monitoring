import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSessionNrp } from "@/lib/session";

export async function requireSession(): Promise<string | NextResponse> {
  const nrp = await getSessionNrp();
  if (!nrp) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return nrp;
}

/** Monitoring (tambah/hapus/daftar pembaca) khusus admin. */
export async function requireAdmin(): Promise<string | NextResponse> {
  const nrp = await getSessionNrp();
  if (!nrp) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = supabaseAdmin();
  const { data } = await supabase
    .from("karyawan")
    .select("is_admin")
    .eq("nrp", nrp)
    .single();
  if (!data) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!data.is_admin) {
    return NextResponse.json({ error: "Hanya admin yang boleh mengakses" }, { status: 403 });
  }
  return nrp;
}

/**
 * Bersihkan input pencarian untuk filter PostgREST `.or(...ilike...)`:
 * koma/tanda kurung memutus sintaks, % _ adalah wildcard.
 */
export function sanitizeLike(q: string, max = 100): string {
  return q
    .replace(/[,()%()"';\\]/g, "")
    .trim()
    .slice(0, max);
}
