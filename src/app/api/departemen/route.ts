import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";

/** Daftar resmi departemen + perusahaan (distinct) untuk pilihan target dokumen. */
export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  const supabase = supabaseAdmin();
  const { count } = await supabase
    .from("karyawan")
    .select("nrp", { count: "exact", head: true });
  const total = count ?? 0;

  const pages: number[] = [];
  for (let from = 0; from < total; from += 1000) pages.push(from);
  const settled = await Promise.all(
    pages.map(async (from) => {
      const { data, error } = await supabase
        .from("karyawan")
        .select("nm_dept, nm_perusahaan")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      return data ?? [];
    })
  );

  const deptMap = new Map<string, number>();
  const compMap = new Map<string, number>();
  for (const rows of settled) {
    for (const r of rows as { nm_dept: string | null; nm_perusahaan: string | null }[]) {
      const d = String(r.nm_dept ?? "").trim();
      if (d) deptMap.set(d, (deptMap.get(d) ?? 0) + 1);
      const c = String(r.nm_perusahaan ?? "").trim();
      if (c) compMap.set(c, (compMap.get(c) ?? 0) + 1);
    }
  }
  const departemen = [...deptMap.entries()]
    .map(([dept, jumlah]) => ({ dept, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah || a.dept.localeCompare(b.dept));
  const perusahaan = [...compMap.entries()]
    .map(([nama, jumlah]) => ({ nama, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama));
  return NextResponse.json(
    { departemen, perusahaan },
    { headers: { "Cache-Control": "private, max-age=3600" } }
  );
}
