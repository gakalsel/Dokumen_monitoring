import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";

/** Daftar departemen resmi (distinct nm_dept) untuk pilihan target dokumen. */
export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  const supabase = supabaseAdmin();
  const depts = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("karyawan")
      .select("nm_dept")
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const r of data) {
      const d = String(r.nm_dept ?? "").trim();
      if (d) depts.set(d, (depts.get(d) ?? 0) + 1);
    }
    if (data.length < 1000) break;
  }
  const list = [...depts.entries()]
    .map(([dept, jumlah]) => ({ dept, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah || a.dept.localeCompare(b.dept));
  return NextResponse.json(
    { departemen: list },
    { headers: { "Cache-Control": "private, max-age=300" } }
  );
}
