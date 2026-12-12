import { NextResponse } from "next/server";
import { parse } from "csv-parse/sync";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/guards";

const MAX_CSV_BYTES = 5 * 1024 * 1024;
const BATCH = 500;

// Kolom yang boleh masuk dari CSV (is_admin SENGAJA dikecualikan agar
// import tidak bisa mengubah/mencabut hak admin yang sudah ada).
const ALLOWED_COLS = [
  "nrp",
  "id_isafe",
  "source_data",
  "nm_karyawan",
  "nik_ktp",
  "email_karyawan",
  "nm_perusahaan",
  "convert_perusahaan",
  "partner_type",
  "nm_dept",
  "jabatan_karyawan",
  "posisi_karyawan",
] as const;

/**
 * Import karyawan dari CSV — sama formatnya dengan inject/tbu_karyawan.csv.
 * Khusus admin. Upsert per NRP (tambah baru / perbarui data yang ada).
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  if (!file || file.size === 0) {
    return NextResponse.json({ error: "Pilih file CSV terlebih dahulu" }, { status: 400 });
  }
  const name = (file.name || "").toLowerCase();
  if (!name.endsWith(".csv") && file.type !== "text/csv") {
    return NextResponse.json({ error: "File harus berformat .csv" }, { status: 400 });
  }
  if (file.size > MAX_CSV_BYTES) {
    return NextResponse.json({ error: "Ukuran CSV maksimal 5MB" }, { status: 400 });
  }

  let records: Record<string, string>[];
  try {
    const text = await file.text();
    records = parse(text, { columns: true, skip_empty_lines: true, trim: true });
  } catch {
    return NextResponse.json({ error: "CSV tidak bisa dibaca. Pastikan formatnya benar." }, { status: 400 });
  }
  if (records.length === 0) {
    return NextResponse.json({ error: "CSV kosong — tidak ada baris data" }, { status: 400 });
  }
  if (!("nrp" in (records[0] ?? {}))) {
    return NextResponse.json({ error: "Kolom 'nrp' tidak ditemukan di CSV" }, { status: 400 });
  }

  const rows: Record<string, string | null>[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const r of records) {
    const nrp = String(r.nrp ?? "").trim();
    if (!nrp || seen.has(nrp)) {
      skipped++;
      continue;
    }
    seen.add(nrp);
    const row: Record<string, string | null> = { nrp };
    for (const col of ALLOWED_COLS) {
      if (col === "nrp") continue;
      // Simpan mentah sebagai teks (NIK 6.3E+15 tidak boleh jadi angka).
      row[col] = col in r ? String(r[col] ?? "").trim() || null : null;
    }
    rows.push(row);
  }

  const supabase = supabaseAdmin();
  let imported = 0;
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const { error } = await supabase.from("karyawan").upsert(batch, { onConflict: "nrp" });
    if (error) {
      errors.push(`Baris ${i + 1}-${i + batch.length}: ${error.message}`);
    } else {
      imported += batch.length;
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    totalBaris: records.length,
    imported,
    skipped,
    gagal: rows.length - imported,
    errors: errors.slice(0, 5),
  });
}
