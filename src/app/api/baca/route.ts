import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSessionUser, sanitizeLike } from "@/lib/guards";
import { selectDocuments } from "@/lib/targeting";

// Kolom ringan untuk daftar (tanpa deskripsi). Urutan unread-first
// dihitung di memori dari id + read_at agar tidak narik full rows.
const LIST_COLS =
  "id,judul,nomor_dokumen,kategori,file_url,file_name,drive_file_id,target_depts,target_perusahaan,quiz_wajib,passing_score,wajib_baca,created_at";

export async function GET(req: Request) {
  const me = await getSessionUser();
  if (me instanceof NextResponse) return me;
  const nrp = me.nrp;
  const userDept = (me.nm_dept ?? "").trim().toUpperCase();
  const userComp = (me.nm_perusahaan ?? "").trim().toUpperCase();

  const u = new URL(req.url);
  const q = sanitizeLike(u.searchParams.get("q") ?? "").toLowerCase();
  const status = u.searchParams.get("status") ?? "semua";
  const page = Math.max(1, Number(u.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(
    100,
    Math.max(5, Number(u.searchParams.get("limit") ?? 20) || 20)
  );

  const supabase = supabaseAdmin();
  // Ambil semua dokumen per halaman (hindari batas 1000 baris Supabase)
  type DocLite = {
    id: string;
    judul: string;
    nomor_dokumen: string | null;
    kategori: string | null;
    file_name: string | null;
    drive_file_id: string | null;
    target_depts: string[] | null;
    target_perusahaan: string[] | null;
    quiz_wajib: boolean | null;
    passing_score: number | null;
    wajib_baca: boolean;
    created_at: string;
  };
  const allDocs: DocLite[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: docs, error } = await selectDocuments(
      LIST_COLS,
      async (cols) =>
        (await supabase
          .from("documents")
          .select(cols)
          .order("created_at", { ascending: false })
          .range(from, from + 999)) as {
          data: DocLite[] | null;
          error: { message?: string } | null;
        }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!docs || docs.length === 0) break;
    allDocs.push(...(docs as DocLite[]));
    if (docs.length < 1000) break;
  }

  // Filter dept + perusahaan: NULL/kosong = semua boleh. Admin lewati filter.
  const visibleDocs = me.is_admin
    ? allDocs
    : allDocs.filter((d) => {
        const t = Array.isArray(d.target_depts)
          ? d.target_depts.map((x) => String(x).trim().toUpperCase()).filter(Boolean)
          : [];
        const c = Array.isArray(d.target_perusahaan)
          ? d.target_perusahaan.map((x) => String(x).trim().toUpperCase()).filter(Boolean)
          : [];
        return (
          (t.length === 0 || t.includes(userDept)) &&
          (c.length === 0 || c.includes(userComp))
        );
      });

  const allReads: { document_id: string; read_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: reads } = await supabase
      .from("document_reads")
      .select("document_id, read_at")
      .eq("nrp", nrp)
      .range(from, from + 999);
    if (!reads || reads.length === 0) break;
    allReads.push(...reads);
    if (reads.length < 1000) break;
  }
  const map = new Map(allReads.map((r) => [r.document_id, r.read_at]));

  let rows = visibleDocs.map((d) => ({ ...d, read_at: map.get(d.id) ?? null }));
  // Jangan bocorkan array target ke client umum (cukup admin di monitoring).
  for (const r of rows) {
    delete (r as { target_depts?: unknown }).target_depts;
    delete (r as { target_perusahaan?: unknown }).target_perusahaan;
  }
  const sudahCount = rows.filter((r) => r.read_at).length;
  const totalDocs = rows.length;

  if (status === "belum") rows = rows.filter((r) => !r.read_at);
  else if (status === "sudah") rows = rows.filter((r) => r.read_at);
  if (q) {
    rows = rows.filter((r) =>
      `${r.judul} ${r.nomor_dokumen ?? ""} ${r.kategori ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }
  rows.sort((a, b) => {
    if (!a.read_at && b.read_at) return -1;
    if (a.read_at && !b.read_at) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const slice = rows.slice((safePage - 1) * limit, safePage * limit);

  return NextResponse.json({
    dokumen: slice,
    page: safePage,
    limit,
    total,
    totalPages,
    totalDocs,
    sudahCount,
    belumCount: totalDocs - sudahCount,
  });
}
