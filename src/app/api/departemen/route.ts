import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";

/** Daftar departemen resmi (distinct nm_dept) untuk pilihan target dokumen. */
export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  const supabase = supabaseAdmin();
  // Hitung total dulu agar semua range bisa jalan paralel (bukan berantai).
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
        .select("nm_dept")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      return data ?? [];
    })
  );

  const depts = new Map<string, number>();
  for (const rows of settled) {
    for (const r of rows as { nm_dept: string | null }[]) {
      const d = String(r.nm_dept ?? "").trim();
      if (d) depts.set(d, (depts.get(d) ?? 0) + 1);
    }
  }
  const list = [...depts.entries()]
    .map(([dept, jumlah]) => ({ dept, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah || a.dept.localeCompare(b.dept));
  return NextResponse.json(
    { departemen: list },
    { headers: { "Cache-Control": "private, max-age=3600" } }
  );
}
