import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, getSessionUser, sanitizeLike } from "@/lib/guards";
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

  // Peta akses ringan: cara user dept vs target tiap dokumen.
  // NULL/kosong = semua dept boleh (dokumen lama otomatis begitu).
  const accessMap = new Map<string, string[]>();
  {
    for (let f = 0; ; f += 1000) {
      const { data, error: aErr } = await supabase
        .from("documents")
        .select("id, target_depts")
        .range(f, f + 999);
      if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });
      if (!data || data.length === 0) break;
      for (const d of data) {
        const t = Array.isArray(d.target_depts)
          ? d.target_depts.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean)
          : [];
        accessMap.set(d.id, t);
      }
      if (data.length < 1000) break;
    }
  }
  const userDept = (me.nm_dept ?? "").trim().toUpperCase();
  // Dokumen yang TIDAK boleh dilihat user ini (bertarget ke dept lain).
  // Admin lewati filter. Daftar ini kecil selama targeting jadi pengecualian.
  const excludedIds = me.is_admin
    ? []
    : [...accessMap.entries()]
        .filter(([, t]) => t.length > 0 && !t.includes(userDept))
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
  // dokumen bertarget → headcount dept target; dokumen semua → seluruh karyawan.
  const targetedDepts = new Set<string>();
  for (const t of accessMap.values()) for (const d of t) targetedDepts.add(d);
  const headcount = new Map<string, number>();
  if (targetedDepts.size > 0) {
    for (let f = 0; ; f += 1000) {
      const { data } = await supabase.from("karyawan").select("nm_dept").range(f, f + 999);
      if (!data || data.length === 0) break;
      for (const r of data) {
        const d = String(r.nm_dept ?? "").trim().toUpperCase();
        if (d) headcount.set(d, (headcount.get(d) ?? 0) + 1);
      }
      if (data.length < 1000) break;
    }
  }
  const audienceOf = (targets: string[]) =>
    targets.length === 0
      ? kCount
      : targets.reduce((s, d) => s + (headcount.get(d.toUpperCase()) ?? 0), 0);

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
  for (const [, t] of accessMap.entries()) {
    if (!me.is_admin && t.length > 0 && !t.includes(userDept)) continue;
    audienceSum += audienceOf(t);
  }
  const result = (docs ?? []).map((d) => {
    const raw = (accessMap.get(d.id) ?? []).map((x) => String(x).trim().toUpperCase()).filter(Boolean);
    const targets = Array.isArray(d.target_depts) && d.target_depts.length > 0
      ? d.target_depts.map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean)
      : raw;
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

  // Target departemen: JSON array kode dept, kosong = semua dept boleh.
  let target_depts: string[] | null = null;
  const rawTarget = String(form.get("target_depts") ?? "").trim();
  if (rawTarget) {
    try {
      const parsed: unknown = JSON.parse(rawTarget);
      if (Array.isArray(parsed)) {
        const clean = [...new Set(
          parsed.map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z0-9]{2,10}$/.test(x))
        )].slice(0, 20);
        if (clean.length > 0) target_depts = clean;
      }
    } catch {
      return NextResponse.json({ error: "Format target departemen tidak valid" }, { status: 400 });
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

  const { data, error } = await supabase
    .from("documents")
    .insert({ judul, nomor_dokumen, kategori, deskripsi, file_url, file_name, drive_file_id, target_depts, created_by_nrp: nrp })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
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
