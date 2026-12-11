import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession, requireAdmin, sanitizeLike } from "@/lib/guards";
import { uploadToDrive, isDriveConfigured } from "@/lib/gdrive";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export async function GET(req: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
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

  let query = supabase
    .from("documents")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);
  if (q) {
    const like = `%${q}%`;
    query = query.or(
      `judul.ilike.${like},nomor_dokumen.ilike.${like},kategori.ilike.${like}`
    );
  }
  const { data: docs, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const [{ count: totalKaryawan }, { count: totalReads }, { count: totalDocs }] =
    await Promise.all([
      supabase.from("karyawan").select("*", { count: "exact", head: true }),
      supabase.from("document_reads").select("*", { count: "exact", head: true }),
      supabase.from("documents").select("*", { count: "exact", head: true }),
    ]);
  const kCount = totalKaryawan ?? 0;
  const dCount = totalDocs ?? 0;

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

  const result = (docs ?? []).map((d) => ({
    ...d,
    total_baca: counts[d.id] ?? 0,
  }));
  const total = q ? (count ?? 0) : dCount;
  return NextResponse.json({
    dokumen: result,
    totalKaryawan: kCount,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    // Rata-rata kepatuhan global (ringan: 2 query count)
    avgCompliance:
      dCount > 0 && kCount > 0
        ? Math.min(100, Math.round(((totalReads ?? 0) / (dCount * kCount)) * 100))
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
    .insert({ judul, nomor_dokumen, kategori, deskripsi, file_url, file_name, drive_file_id, created_by_nrp: nrp })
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
