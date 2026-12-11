#!/usr/bin/env node
// Import karyawan dari inject/tbu_karyawan.csv ke Supabase
// Usage:
//   node scripts/import-karyawan.mjs --dry-run
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-karyawan.mjs
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";

const CSV_PATH = path.join(process.cwd(), "inject", "tbu_karyawan.csv");
const DRY = process.argv.includes("--dry-run");

function loadRows() {
  const raw = fs.readFileSync(CSV_PATH, "utf8");
  const records = parse(raw, { columns: true, skip_empty_lines: true, trim: true });
  return records
    .map((r) => ({
      nrp: String(r.nrp ?? "").trim(),
      site_id: String(r.site_id ?? "").trim() || null,
      id_isafe: String(r.id_isafe ?? "").trim() || null,
      source_data: String(r.source_data ?? "").trim() || null,
      nm_karyawan: String(r.nm_karyawan ?? "").trim() || null,
      // Simpan mentah sebagai teks — jangan Number() (NIK bisa jadi 6.3E+15)
      nik_ktp: String(r.nik_ktp ?? "").trim() || null,
      email_karyawan: String(r.email_karyawan ?? "").trim() || null,
      nm_perusahaan: String(r.nm_perusahaan ?? "").trim() || null,
      convert_perusahaan: String(r.convert_perusahaan ?? "").trim() || null,
      partner_type: String(r.partner_type ?? "").trim() || null,
      nm_dept: String(r.nm_dept ?? "").trim() || null,
      jabatan_karyawan: String(r.jabatan_karyawan ?? "").trim() || null,
      posisi_karyawan: String(r.posisi_karyawan ?? "").trim() || null,
    }))
    .filter((r) => r.nrp.length > 0);
}

const rows = loadRows();
console.log(`rows=${rows.length} from ${CSV_PATH}`);

if (DRY) {
  console.log("dry-run: tidak menulis ke Supabase");
  const s = rows[0];
  console.log(`sample: nrp=${s?.nrp} nm=${s?.nm_karyawan} dept=${s?.nm_dept}`);
  process.exit(0);
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY env");
  process.exit(1);
}

const { createClient } = await import("@supabase/supabase-js");
const supabase = createClient(url, key);

const BATCH = 500;
let upserted = 0;
for (let i = 0; i < rows.length; i += BATCH) {
  const batch = rows.slice(i, i + BATCH);
  const { error } = await supabase.from("karyawan").upsert(batch, { onConflict: "nrp" });
  if (error) {
    console.error(`batch ${i}-${i + batch.length} failed:`, error.message);
    process.exit(1);
  }
  upserted += batch.length;
  console.log(`upserted ${upserted}/${rows.length}`);
}
console.log(`DONE upserted=${upserted}`);
