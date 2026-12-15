import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/guards";
import { selectDocuments } from "@/lib/targeting";

/**
 * Export Excel data pembaca 1 dokumen (khusus admin).
 * Isi = seluruh audiens (target_depts/perusahaan dihormati) +
 * status Sudah/Belum, waktu baca, dan nilai kuis bila ada.
 */
export const maxDuration = 60;

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/export">
) {
  try {
    const admin = await requireAdmin();
    if (admin instanceof NextResponse) return admin;
    const { id } = await ctx.params;
    const supabase = supabaseAdmin();

    const { data: doc, error: dErr } = await selectDocuments(
      "id, judul, nomor_dokumen, target_depts, target_perusahaan, quiz_wajib",
      async (cols) =>
        (await supabase.from("documents").select(cols).eq("id", id).single()) as {
          data: {
            id: string;
            judul: string;
            nomor_dokumen: unknown;
            quiz_wajib?: unknown;
            target_depts?: unknown;
            target_perusahaan?: unknown;
          } | null;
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
  const targetDepts = normArr(
    (doc as { target_depts?: unknown }).target_depts
  );
  const targetComps = normArr(
    (doc as { target_perusahaan?: unknown }).target_perusahaan
  );
  const targeted = targetDepts.length > 0 || targetComps.length > 0;

  // 1. Semua karyawan (paralel per 1000)
  type Kar = {
    nrp: string;
    nm_karyawan: string | null;
    nm_dept: string | null;
    nm_perusahaan: string | null;
    jabatan_karyawan: string | null;
    posisi_karyawan: string | null;
  };
  const { count: nKar } = await supabase
    .from("karyawan")
    .select("nrp", { count: "exact", head: true });
  const pages: number[] = [];
  for (let f = 0; f < (nKar ?? 0); f += 1000) pages.push(f);
  let semua: Kar[] = [];
  try {
    const settled = await Promise.all(
      pages.map(async (f) => {
        const { data, error } = await supabase
          .from("karyawan")
          .select("nrp,nm_karyawan,nm_dept,nm_perusahaan,jabatan_karyawan,posisi_karyawan")
          .range(f, f + 999);
        if (error) throw new Error(error.message);
        return (data ?? []) as Kar[];
      })
    );
    semua = settled.flat();
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message || "Gagal memuat karyawan" },
      { status: 500 }
    );
  }
  const audiens = targeted
    ? semua.filter((r) => {
        const d = String(r.nm_dept ?? "").trim().toUpperCase();
        const c = String(r.nm_perusahaan ?? "").trim().toUpperCase();
        return (
          (targetDepts.length === 0 || targetDepts.includes(d)) &&
          (targetComps.length === 0 || targetComps.includes(c))
        );
      })
    : semua;

  // 2. Waktu baca (map NRP -> read_at)
  const readMap = new Map<string, string>();
  for (let f = 0; ; f += 1000) {
    const { data, error } = await supabase
      .from("document_reads")
      .select("nrp, read_at")
      .eq("document_id", id)
      .range(f, f + 999);
    if (error)
      return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const r of data as { nrp: string; read_at: string }[])
      readMap.set(r.nrp, r.read_at);
    if (data.length < 1000) break;
  }

  // 3. Nilai kuis (bila dokumen berkuis)
  const { count: nSoal } = await supabase
    .from("quiz_questions")
    .select("id", { count: "exact", head: true })
    .eq("document_id", id);
  const adaKuis = (nSoal ?? 0) > 0;
  const kuisMap = new Map<string, { skor: number; lulus: boolean; benar: number; total: number }>();
  if (adaKuis) {
    for (let f = 0; ; f += 1000) {
      const { data, error } = await supabase
        .from("quiz_attempts")
        .select("nrp, skor, lulus, benar, total")
        .eq("document_id", id)
        .range(f, f + 999);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      if (!data || data.length === 0) break;
      for (const a of data as { nrp: string; skor: number; lulus: boolean; benar: number; total: number }[])
        kuisMap.set(a.nrp, { skor: a.skor, lulus: a.lulus, benar: a.benar, total: a.total });
      if (data.length < 1000) break;
    }
  }

  // 4. Susun baris Excel (urut: Sudah dulu terbaru, lalu Belum A-Z)
  const sudahRows = audiens.filter((r) => readMap.has(r.nrp));
  const belumRows = audiens.filter((r) => !readMap.has(r.nrp));
  sudahRows.sort((a, b) =>
    String(readMap.get(b.nrp) ?? "").localeCompare(String(readMap.get(a.nrp) ?? ""))
  );
  belumRows.sort((a, b) =>
    String(a.nm_karyawan ?? "").localeCompare(String(b.nm_karyawan ?? ""))
  );
  const urut = [...sudahRows, ...belumRows];

  const fmtWaktu = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const rows = urut.map((r, i) => {
    const readAt = readMap.get(r.nrp);
    const k = kuisMap.get(r.nrp);
    return {
      No: i + 1,
      NRP: r.nrp,
      Nama: r.nm_karyawan ?? "",
      Departemen: r.nm_dept ?? "",
      Perusahaan: r.nm_perusahaan ?? "",
      Jabatan: r.jabatan_karyawan ?? "",
      Posisi: r.posisi_karyawan ?? "",
      Status: readAt ? "Sudah Membaca" : "Belum Membaca",
      "Waktu Dibaca": readAt ? fmtWaktu(readAt) : "",
      ...(adaKuis
        ? {
            "Skor Kuis": k != null ? k.skor : "",
            "Hasil Kuis": k == null ? "" : k.lulus ? "Lulus" : "Tidak Lulus",
          }
        : {}),
    };
  });

  // 5. Bangun workbook
  const ws = XLSX.utils.json_to_sheet(rows, { skipHeader: false });
  ws["!cols"] = [
    { wch: 5 }, // No
    { wch: 14 }, // NRP
    { wch: 30 }, // Nama
    { wch: 18 }, // Dept
    { wch: 18 }, // Perusahaan
    { wch: 22 }, // Jabatan
    { wch: 22 }, // Posisi
    { wch: 15 }, // Status
    { wch: 18 }, // Waktu
    ...(adaKuis ? [{ wch: 10 }, { wch: 13 }] : []),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pembaca");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const body = new Uint8Array(buf);

  // Nama file: judul boleh mengandung emoji/aksen (mis. "📢 ...").
  // Header HTTP hanya menerima ByteString (Latin1) — emoji melempar
  // "Cannot convert argument to a ByteString". Maka:
  // - filename="..." (kompatibel) = ASCII saja,
  // - filename*=UTF-8''... = nama asli ter-encode (dipakai browser modern).
  // Potong per code-point agar tidak membelah pasangan surrogate emoji.
  const cleaned = String(doc.judul)
    .replace(/[\\/:*?"<>|]/g, "")
    .trim()
    .replace(/\s+/g, "_");
  const pendek = Array.from(cleaned).slice(0, 60).join("") || "dokumen";
  const asciiFallback = pendek.replace(/[^\x20-\x7E]/g, "_") || "dokumen";
  const filename = `Pembaca_${asciiFallback}.xlsx`;
  const filenameStar = encodeURIComponent(`Pembaca_${pendek}.xlsx`);

  return new Response(body, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${filenameStar}`,
      "Cache-Control": "no-store",
    },
  });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message || "Gagal mengekspor Excel" },
      { status: 500 }
    );
  }
}
