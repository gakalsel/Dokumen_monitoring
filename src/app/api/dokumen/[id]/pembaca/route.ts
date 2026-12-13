import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, sanitizeLike } from "@/lib/guards";

const KARYAWAN_COLS =
  "nrp,nm_karyawan,nm_dept,nm_perusahaan,jabatan_karyawan,posisi_karyawan";

function getParams(url: string) {
  const u = new URL(url);
  const tab = u.searchParams.get("tab") === "belum" ? "belum" : "sudah";
  const q = sanitizeLike(u.searchParams.get("q") ?? "", 50);
  const page = Math.max(1, Number(u.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(
    100,
    Math.max(10, Number(u.searchParams.get("limit") ?? 50) || 50)
  );
  return { tab, q, page, limit };
}

export async function GET(req: Request, ctx: RouteContext<"/api/dokumen/[id]/pembaca">) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const { id } = await ctx.params;
  const { tab, q, page, limit } = getParams(req.url);
  const supabase = supabaseAdmin();
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  try {
    // Hitungan ringan untuk badge tab (tanpa narik baris)
    const [{ count: totalKaryawan }, { count: sudahCount }] = await Promise.all([
      supabase.from("karyawan").select("*", { count: "exact", head: true }),
      supabase
        .from("document_reads")
        .select("*", { count: "exact", head: true })
        .eq("document_id", id),
    ]);
    const total = totalKaryawan ?? 0;
    const sudah = sudahCount ?? 0;
    const belum = Math.max(0, total - sudah);

    if (tab === "sudah") {
      // Daftar pembaca + biodata (join), halaman per halaman
      let query = supabase
        .from("document_reads")
        .select(`nrp, read_at, karyawan!inner(${KARYAWAN_COLS})`, { count: "exact" })
        .eq("document_id", id)
        .order("read_at", { ascending: false })
        .range(from, to);
      if (q) {
        const like = `%${q}%`;
        query = query.or(
          `nrp.ilike.${like},karyawan.nm_karyawan.ilike.${like},karyawan.nm_dept.ilike.${like}`
        );
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      // Tempel nilai kuis (1x kesempatan → 1 baris per NRP, ambil semua lalu petakan)
      const pageNrps = (data ?? []).map((r) => r.nrp);
      const nilaiMap = new Map<string, { skor: number; lulus: boolean }>();
      if (pageNrps.length > 0) {
        const { data: atts } = await supabase
          .from("quiz_attempts")
          .select("nrp, skor, lulus")
          .eq("document_id", id)
          .in("nrp", pageNrps);
        for (const a of atts ?? []) nilaiMap.set(a.nrp, { skor: a.skor, lulus: a.lulus });
      }
      const rows = (data ?? []).map((r) => ({
        ...(r.karyawan as object),
        read_at: r.read_at,
        kuis: nilaiMap.get(r.nrp) ?? null,
      }));
      return NextResponse.json({
        rows,
        sudahCount: sudah,
        belumCount: belum,
        totalKaryawan: total,
        page,
        limit,
        total: count ?? sudah,
        totalPages: Math.max(1, Math.ceil((count ?? sudah) / limit)),
      });
    }

    // Tab "belum": karyawan yang NRP-nya TIDAK ada di daftar pembaca
    // Ambil dulu NRP pembaca (ringan: 1 kolom). Dokumen internal: anggap < 2000 pembaca.
    const readNrps: string[] = [];
    for (let f = 0; ; f += 1000) {
      const { data, error } = await supabase
        .from("document_reads")
        .select("nrp")
        .eq("document_id", id)
        .range(f, f + 999);
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) break;
      readNrps.push(...data.map((r) => r.nrp));
      if (data.length < 1000) break;
      if (readNrps.length > 5000) break; // pengaman URL
    }

    let query = supabase
      .from("karyawan")
      .select(KARYAWAN_COLS, { count: "exact" })
      .order("nm_karyawan", { ascending: true })
      .range(from, to);
    if (readNrps.length > 0 && readNrps.length <= 5000) {
      query = query.not("nrp", "in", `(${readNrps.join(",")})`);
    }
    if (q) {
      const like = `%${q}%`;
      query = query.or(`nrp.ilike.${like},nm_karyawan.ilike.${like},nm_dept.ilike.${like}`);
    }
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({
      rows: data ?? [],
      sudahCount: sudah,
      belumCount: belum,
      totalKaryawan: total,
      page,
      limit,
      total: count ?? belum,
      totalPages: Math.max(1, Math.ceil((count ?? belum) / limit)),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal memuat pembaca";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
