import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, getSessionUser, sanitizeLike } from "@/lib/guards";
import { selectDocuments, isMissingColumnError } from "@/lib/targeting";
import { uploadToDrive, isDriveConfigured } from "@/lib/gdrive";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export async function GET(req: Request) {
  const me = await getSessionUser();
  if (me instanceof NextResponse) return me;
  const supabase = supabaseAdmin();
  const u = new URL(req.url);
  const q = sanitizeLike(u.searchParams.get("q") ?? "");
  const page = Math.max(1, Number(u.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(
    100,
    Math.max(5, Number(u.searchParams.get("limit") ?? 20) || 20)
  );
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // Peta akses ringan: target dept + perusahaan tiap dokumen.
  // NULL/kosong = semua boleh (dokumen lama otomatis begitu).
  type Targets = { depts: string[]; comps: string[] };
  const norm = (v: unknown): string[] =>
    Array.isArray(v)
      ? [...new Set(v.map((x) => String(x).trim().toUpperCase()).filter(Boolean))]
      : [];
  const accessMap = new Map<string, Targets>();
  {
    for (let f = 0; ; f += 1000) {
      const { data, error: aErr } = await selectDocuments(
        "id, target_depts, target_perusahaan",
        async (cols) =>
          (await supabase.from("documents").select(cols).range(f, f + 999)) as {
            data: { id: string; target_depts: unknown; target_perusahaan?: unknown }[] | null;
            error: { message?: string } | null;
          }
      );
      if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });
      if (!data || data.length === 0) break;
      for (const d of data) {
        accessMap.set(d.id, { depts: norm(d.target_depts), comps: norm(d.target_perusahaan) });
      }
      if (data.length < 1000) break;
    }
  }
  const userDept = (me.nm_dept ?? "").trim().toUpperCase();
  const userComp = (me.nm_perusahaan ?? "").trim().toUpperCase();
  const visible = (t: Targets) =>
    me.is_admin ||
    ((t.depts.length === 0 || t.depts.includes(userDept)) &&
      (t.comps.length === 0 || t.comps.includes(userComp)));
  // Dokumen yang TIDAK boleh dilihat user ini. Daftar ini kecil selama
  // targeting jadi pengecualian (bukan aturan umum).
  const excludedIds = [...accessMap.entries()]
    .filter(([, t]) => !visible(t))
    .map(([id]) => id);
  if (excludedIds.length > 2000) {
    return NextResponse.json(
      { error: "Terlalu banyak dokumen — hubungi admin" },
      { status: 500 }
    );
  }

  let query = supabase
    .from("documents")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);
  if (excludedIds.length > 0) query = query.not("id", "in", `(${excludedIds.join(",")})`);
  if (q) {
    const like = `%${q}%`;
    query = query.or(
      `judul.ilike.${like},nomor_dokumen.ilike.${like},kategori.ilike.${like}`
    );
  }
  const { data: docs, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const [{ count: totalKaryawan }, { count: totalReads }] = await Promise.all([
    supabase.from("karyawan").select("*", { count: "exact", head: true }),
    supabase.from("document_reads").select("*", { count: "exact", head: true }),
  ]);
  const kCount = totalKaryawan ?? 0;

  // Audience per dokumen + rata-rata kepatuhan dengan aturan denominator:
  // dokumen bertarget → headcount kombinasi (dept × perusahaan) yang cocok;
  // dokumen semua → seluruh karyawan.
  const anyTargeted = [...accessMap.values()].some((t) => t.depts.length > 0 || t.comps.length > 0);
  const headcount = new Map<string, number>(); // kunci: "DEPT||PERUSAHAAN"
  if (anyTargeted) {
    for (let f = 0; ; f += 1000) {
      const { data } = await supabase.from("karyawan").select("nm_dept, nm_perusahaan").range(f, f + 999);
      if (!data || data.length === 0) break;
      for (const r of data) {
        const key = `${String(r.nm_dept ?? "").trim().toUpperCase()}||${String(r.nm_perusahaan ?? "").trim().toUpperCase()}`;
        headcount.set(key, (headcount.get(key) ?? 0) + 1);
      }
      if (data.length < 1000) break;
    }
  }
  const audienceOf = (t: Targets): number => {
    if (t.depts.length === 0 && t.comps.length === 0) return kCount;
    let sum = 0;
    for (const [key, n] of headcount) {
      const sep = key.indexOf("||");
      const d = key.slice(0, sep);
      const c = key.slice(sep + 2);
      if ((t.depts.length === 0 || t.depts.includes(d)) && (t.comps.length === 0 || t.comps.includes(c))) {
        sum += n;
      }
    }
    return sum;
  };

  // Hitung progres hanya untuk dokumen di halaman ini (1 query kecil)
  const ids = (docs ?? []).map((d) => d.id);
  const counts: Record<string, number> = {};
  if (ids.length > 0) {
    const { data: reads } = await supabase
      .from("document_reads")
      .select("document_id")
      .in("document_id", ids);
    for (const r of reads ?? []) {
      counts[r.document_id] = (counts[r.document_id] ?? 0) + 1;
    }
  }

  let audienceSum = 0;
  for (const t of accessMap.values()) {
    if (!visible(t)) continue;
    audienceSum += audienceOf(t);
  }
  const result = (docs ?? []).map((d) => {
    const raw = accessMap.get(d.id) ?? { depts: [], comps: [] };
    const targets: Targets = {
      depts: Array.isArray(d.target_depts) && d.target_depts.length > 0
        ? norm(d.target_depts)
        : raw.depts,
      comps: Array.isArray(d.target_perusahaan) && d.target_perusahaan.length > 0
        ? norm(d.target_perusahaan)
        : raw.comps,
    };
    const audience = audienceOf(targets);
    return { ...d, total_baca: counts[d.id] ?? 0, audience };
  });
  const total = count ?? 0;
  return NextResponse.json({
    dokumen: result,
    totalKaryawan: kCount,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    // Rata-rata kepatuhan global (denominator = jumlah audience semua dokumen tampil)
    avgCompliance:
      audienceSum > 0
        ? Math.min(100, Math.round(((totalReads ?? 0) / audienceSum) * 100))
        : 0,
  });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const nrp = admin;

  const form = await req.formData();
  const judul = String(form.get("judul") ?? "").trim();
  const nomor_dokumen = String(form.get("nomor_dokumen") ?? "").trim() || null;
  const kategori = String(form.get("kategori") ?? "").trim() || null;
  const deskripsi = String(form.get("deskripsi") ?? "").trim() || null;
  const file = form.get("file") as File | null;

  if (!judul) return NextResponse.json({ error: "Judul wajib diisi" }, { status: 400 });

  // Target departemen & perusahaan: JSON array, kosong = semua boleh.
  const parseTarget = (raw: string, label: string): string[] | null => {
    const t = raw.trim();
    if (!t) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch {
      throw new Error(`Format target ${label} tidak valid`);
    }
    if (!Array.isArray(parsed)) throw new Error(`Format target ${label} tidak valid`);
    const clean = [...new Set(
      parsed.map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z0-9 .&/-]{2,40}$/.test(x))
    )].slice(0, 20);
    return clean.length > 0 ? clean : null;
  };
  let target_depts: string[] | null = null;
  let target_perusahaan: string[] | null = null;
  try {
    target_depts = parseTarget(String(form.get("target_depts") ?? ""), "departemen");
    target_perusahaan = parseTarget(String(form.get("target_perusahaan") ?? ""), "perusahaan");
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  // Kuis pemahaman (opsional): { wajib, passing, soal: [{pertanyaan, opsi[], kunci}] }.
  // kunci = index opsi yang benar. Validasi ketat di sini karena tidak ada fitur edit.
  type KuisSoalIn = { pertanyaan: unknown; opsi: unknown; kunci: unknown };
  let quizWajib = false;
  let passingScore = 70;
  let kuisSoal: { pertanyaan: string; opsi: string[]; kunci: number }[] = [];
  const rawKuis = String(form.get("kuis") ?? "").trim();
  if (rawKuis) {
    let parsed: { wajib?: unknown; passing?: unknown; soal?: unknown };
    try {
      parsed = JSON.parse(rawKuis);
    } catch {
      return NextResponse.json({ error: "Format kuis tidak valid" }, { status: 400 });
    }
    quizWajib = parsed.wajib === true;
    const pNum = Number(parsed.passing);
    passingScore = Number.isFinite(pNum) ? Math.min(100, Math.max(0, Math.round(pNum))) : 70;
    const soalArr = Array.isArray(parsed.soal) ? (parsed.soal as KuisSoalIn[]) : [];
    if (soalArr.length > 30) {
      return NextResponse.json({ error: "Maksimal 30 soal per dokumen" }, { status: 400 });
    }
    kuisSoal = [];
    for (let si = 0; si < soalArr.length; si++) {
      const s = soalArr[si] ?? {};
      const pertanyaan = String(s.pertanyaan ?? "").trim().slice(0, 2000);
      const opsi = (Array.isArray(s.opsi) ? s.opsi : [])
        .map((o) => String(o ?? "").trim().slice(0, 500))
        .filter(Boolean)
        .slice(0, 6);
      const kunci = Number(s.kunci);
      if (!pertanyaan) return NextResponse.json({ error: `Soal ${si + 1}: pertanyaan kosong` }, { status: 400 });
      if (opsi.length < 2) return NextResponse.json({ error: `Soal ${si + 1}: minimal 2 opsi jawaban` }, { status: 400 });
      if (!Number.isInteger(kunci) || kunci < 0 || kunci >= opsi.length) {
        return NextResponse.json({ error: `Soal ${si + 1}: kunci jawaban tidak valid` }, { status: 400 });
      }
      kuisSoal.push({ pertanyaan, opsi, kunci });
    }
    if (quizWajib && kuisSoal.length === 0) {
      return NextResponse.json({ error: "Kuis wajib butuh minimal 1 soal" }, { status: 400 });
    }
  }

  const supabase = supabaseAdmin();
  let file_url: string | null = null;
  let file_name: string | null = null;
  let drive_file_id: string | null = null;
  let driveOk = false;
  let driveError: string | null = null;

  if (file && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "Ukuran file maksimal 10MB" }, { status: 400 });
    }
    const origMime = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME.has(origMime)) {
      return NextResponse.json(
        { error: "Tipe file harus PDF atau gambar (PNG/JPG/WebP)" },
        { status: 400 }
      );
    }
    file_name = file.name;
    let buf = Buffer.from(await file.arrayBuffer());
    let mime = (file.type || "").toLowerCase();
    const isImage = mime.startsWith("image/");

    // Foto → kompres + ubah ke WebP (jauh lebih ringan) sebelum upload.
    // sharp di-import lazy agar hanya dimuat saat ada upload gambar.
    if (isImage) {
      try {
        const { default: sharp } = await import("sharp");
        buf = await sharp(buf)
          .rotate() // hormati orientasi EXIF foto HP
          .resize({ width: 1920, withoutEnlargement: true })
          .webp({ quality: 70 })
          .toBuffer();
        mime = "image/webp";
        file_name = file_name.replace(/\.[a-zA-Z0-9]+$/, "") + ".webp";
      } catch (e) {
        console.error("Kompres foto gagal, pakai file asli:", e);
      }
    }

    // Utama: Google Drive (Supabase cuma simpan ID). Gagal → fallback storage lama.
    driveOk = false;
    if (isDriveConfigured()) {
      try {
        const up = await uploadToDrive(file_name, mime, buf);
        drive_file_id = up.fileId;
        driveOk = true;
      } catch (e) {
        driveError = e instanceof Error ? e.message : "Drive upload gagal";
        console.error("Drive upload gagal, fallback ke Supabase:", e);
      }
    } else {
      driveError = "Drive belum dikonfigurasi (env hilang)";
    }
    if (!driveOk) {
      const safe = (file_name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${crypto.randomUUID()}-${safe}`;
      const { error: upErr } = await supabase.storage
        .from("dokumen")
        .upload(path, buf, { contentType: mime || "application/octet-stream" });
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
      file_url = path;
    }
  }

  const baseRow = { judul, nomor_dokumen, kategori, deskripsi, file_url, file_name, drive_file_id, created_by_nrp: nrp };
  const quizCols = quizWajib || kuisSoal.length > 0 ? { quiz_wajib: quizWajib, passing_score: passingScore } : {};
  let ins = await supabase
    .from("documents")
    .insert({ ...baseRow, target_depts, target_perusahaan, ...quizCols })
    .select()
    .single();
  // Fallback bila kolom *_baru belum ada di database (migrasi belum jalan):
  // simpan tanpa kolom baru (artinya: semua boleh, tanpa kuis) agar upload tidak gagal total.
  const miss = (name: string) => ins.error && isMissingColumnError(ins.error, name);
  if (miss("target_perusahaan") || miss("quiz_wajib") || miss("passing_score")) {
    ins = await supabase.from("documents").insert({ ...baseRow, target_depts }).select().single();
  }
  if (ins.error && miss("target_depts")) {
    ins = await supabase.from("documents").insert(baseRow).select().single();
  }
  const { data, error } = ins;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Simpan soal kuis. Gagal di sini = hapus dokumennya sekalian agar tidak
  // ada dokumen "kuis wajib" tanpa soal (tidak ada fitur edit).
  if (kuisSoal.length > 0) {
    const docId = (data as { id: string }).id;
    const { error: qErr } = await supabase.from("quiz_questions").insert(
      kuisSoal.map((s, i) => ({
        document_id: docId,
        pertanyaan: s.pertanyaan,
        opsi: s.opsi,
        kunci_index: s.kunci,
        urutan: i,
      }))
    );
    if (qErr) {
      await supabase.from("documents").delete().eq("id", docId);
      return NextResponse.json({ error: `Dokumen gagal disimpan (kuis): ${qErr.message}` }, { status: 500 });
    }
  }
  return NextResponse.json({
    dokumen: data,
    storage: driveOk ? "drive" : "supabase",
    ...(driveOk ? {} : { driveWarning: driveError }),
  });
}

export async function DELETE(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  const supabase = supabaseAdmin();
  const { data: doc } = await supabase.from("documents").select("file_url").eq("id", id).single();
  if (doc?.file_url) {
    await supabase.storage.from("dokumen").remove([doc.file_url]);
  }
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
