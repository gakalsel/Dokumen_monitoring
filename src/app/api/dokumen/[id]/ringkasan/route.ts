import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/guards";

/**
 * Ringkasan kepatuhan 1 dokumen untuk grafik (khusus admin).
 * Aturan denominator: dokumen bertarget → headcount dept target saja;
 * dokumen "semua" (NULL/kosong, termasuk dokumen lama) → seluruh karyawan.
 */
export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/ringkasan">
) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  const { data: doc, error: dErr } = await supabase
    .from("documents")
    .select("id, judul, target_depts")
    .eq("id", id)
    .single();
  if (dErr || !doc) {
    return NextResponse.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });
  }
  const targets = Array.isArray(doc.target_depts)
    ? doc.target_depts.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean)
    : [];

  // NRP pembaca dokumen ini (biasanya sedikit; paginasi untuk aman)
  const readNrps = new Set<string>();
  for (let f = 0; ; f += 1000) {
    const { data, error } = await supabase
      .from("document_reads")
      .select("nrp")
      .eq("document_id", id)
      .range(f, f + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const r of data) readNrps.add(r.nrp);
    if (data.length < 1000) break;
  }

  // Dept + headcount global (1 kolom ringan) — bila ada targeting.
  // Tanpa targeting, cukup 2 count (jauh lebih murah).
  let perDept: { dept: string; sudah: number; belum: number }[] = [];
  let sudah = readNrps.size;
  let total = 0;
  if (targets.length === 0) {
    const { count } = await supabase
      .from("karyawan")
      .select("nrp", { count: "exact", head: true });
    total = count ?? 0;
  } else {
    const deptOf = new Map<string, string>();
    const headcount = new Map<string, number>();
    for (let f = 0; ; f += 1000) {
      const { data, error } = await supabase
        .from("karyawan")
        .select("nrp, nm_dept")
        .range(f, f + 999);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (!data || data.length === 0) break;
      for (const r of data) {
        const d = String(r.nm_dept ?? "").trim().toUpperCase();
        deptOf.set(r.nrp, d);
        if (d) headcount.set(d, (headcount.get(d) ?? 0) + 1);
      }
      if (data.length < 1000) break;
    }
    const agg = new Map<string, { sudah: number; total: number }>();
    for (const t of targets) agg.set(t, { sudah: 0, total: headcount.get(t) ?? 0 });
    for (const nrp of readNrps) {
      const d = deptOf.get(nrp) ?? "";
      if (d && agg.has(d)) agg.get(d)!.sudah += 1;
    }
    perDept = [...agg.entries()]
      .map(([dept, v]) => ({ dept, sudah: v.sudah, belum: Math.max(0, v.total - v.sudah) }))
      .sort((a, b) => b.belum - a.belum || a.dept.localeCompare(b.dept));
    total = perDept.reduce((s, r) => s + r.sudah + r.belum, 0);
    sudah = perDept.reduce((s, r) => s + r.sudah, 0);
  }

  return NextResponse.json({
    dokumenId: id,
    judul: (doc as { judul: string }).judul,
    targetDepts: targets,
    sudahCount: sudah,
    belumCount: Math.max(0, total - sudah),
    totalKaryawan: total,
    perDept,
  });
}
