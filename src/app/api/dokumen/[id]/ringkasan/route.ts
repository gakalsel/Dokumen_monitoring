import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/guards";
import { selectDocuments } from "@/lib/targeting";

/**
 * Ringkasan kepatuhan 1 dokumen untuk grafik (khusus admin).
 * Aturan denominator: dokumen bertarget (dept dan/atau perusahaan) â†’
 * hanya karyawan yang cocok target; dokumen "semua" (NULL/kosong,
 * termasuk dokumen lama) â†’ seluruh karyawan.
 */
export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/ringkasan">
) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  const { data: doc, error: dErr } = await selectDocuments(
    "id, judul, target_depts, target_perusahaan",
    async (cols) =>
      (await supabase.from("documents").select(cols).eq("id", id).single()) as {
        data: { id: string; judul: string; target_depts: unknown; target_perusahaan?: unknown } | null;
        error: { message?: string } | null;
      }
  );
  if (dErr || !doc) {
    return NextResponse.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });
  }
  const normArr = (v: unknown): string[] =>
    Array.isArray(v)
      ? [...new Set(v.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean))]
      : [];
  const targetDepts = normArr(doc.target_depts);
  const targetComps = normArr((doc as { target_perusahaan?: unknown }).target_perusahaan);
  const targeted = targetDepts.length > 0 || targetComps.length > 0;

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

  // Dept + perusahaan + headcount global â€” bila ada targeting.
  // Tanpa targeting, cukup 1 count (jauh lebih murah).
  let perDept: { dept: string; sudah: number; belum: number }[] = [];
  let sudah = readNrps.size;
  let total = 0;
  if (!targeted) {
    const { count } = await supabase
      .from("karyawan")
      .select("nrp", { count: "exact", head: true });
    total = count ?? 0;
  } else {
    const eligible = new Set<string>();
    const deptOf = new Map<string, string>();
    const headcount = new Map<string, number>();
    // Paralel semua halaman sekaligus (bukan berantai): ~9 round-trip jadi ~1.
    const { count: nKar } = await supabase
      .from("karyawan")
      .select("nrp", { count: "exact", head: true });
    const pages: number[] = [];
    for (let f = 0; f < (nKar ?? 0); f += 1000) pages.push(f);
    let settled: { nrp: string; nm_dept: unknown; nm_perusahaan?: unknown }[][];
    try {
      settled = await Promise.all(
        pages.map(async (f) => {
          const { data, error } = await supabase
            .from("karyawan")
            .select("nrp, nm_dept, nm_perusahaan")
            .range(f, f + 999);
          if (error) throw new Error(error.message);
          return (data ?? []) as { nrp: string; nm_dept: unknown; nm_perusahaan?: unknown }[];
        })
      );
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message || "Gagal memuat karyawan" }, { status: 500 });
    }
    for (const rows of settled) {
      for (const r of rows) {
        const d = String(r.nm_dept ?? "").trim().toUpperCase();
        const c = String(r.nm_perusahaan ?? "").trim().toUpperCase();
        deptOf.set(r.nrp, d);
        const ok =
          (targetDepts.length === 0 || targetDepts.includes(d)) &&
          (targetComps.length === 0 || targetComps.includes(c));
        if (ok) {
          eligible.add(r.nrp);
          if (d) headcount.set(d, (headcount.get(d) ?? 0) + 1);
        }
      }
    }
    const agg = new Map<string, { sudah: number; total: number }>();
    for (const [dept, n] of headcount) agg.set(dept, { sudah: 0, total: n });
    for (const nrp of readNrps) {
      if (!eligible.has(nrp)) continue;
      const d = deptOf.get(nrp) ?? "";
      if (d && agg.has(d)) agg.get(d)!.sudah += 1;
    }
    perDept = [...agg.entries()]
      .map(([dept, v]) => ({ dept, sudah: v.sudah, belum: Math.max(0, v.total - v.sudah) }))
      .sort((a, b) => b.belum - a.belum || a.dept.localeCompare(b.dept));
    total = perDept.reduce((s, r) => s + r.sudah + r.belum, 0);
    sudah = perDept.reduce((s, r) => s + r.sudah, 0);
  }

  // Ringkasan kuis (murah: agregasi dari tabel attempts yang kecil).
  const kuis: { ada: boolean; peserta: number; rataNilai: number; lulus: number } = {
    ada: false,
    peserta: 0,
    rataNilai: 0,
    lulus: 0,
  };
  {
    const { count: nSoal } = await supabase
      .from("quiz_questions")
      .select("id", { count: "exact", head: true })
      .eq("document_id", id);
    if ((nSoal ?? 0) > 0) {
      kuis.ada = true;
      const vals: { skor: number; lulus: boolean }[] = [];
      for (let f = 0; ; f += 1000) {
        const { data: atts, error: aErr } = await supabase
          .from("quiz_attempts")
          .select("skor, lulus")
          .eq("document_id", id)
          .range(f, f + 999);
        if (aErr || !atts || atts.length === 0) break;
        vals.push(...atts);
        if (atts.length < 1000) break;
      }
      kuis.peserta = vals.length;
      kuis.lulus = vals.filter((v) => v.lulus).length;
      kuis.rataNilai = vals.length > 0 ? Math.round(vals.reduce((s, v) => s + v.skor, 0) / vals.length) : 0;
    }
  }

  return NextResponse.json({
    dokumenId: id,
    judul: (doc as { judul: string }).judul,
    targetDepts,
    targetPerusahaan: targetComps,
    sudahCount: sudah,
    belumCount: Math.max(0, total - sudah),
    totalKaryawan: total,
    perDept,
    kuis,
  });
}
