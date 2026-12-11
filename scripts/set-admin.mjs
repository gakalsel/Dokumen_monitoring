#!/usr/bin/env node
// Set / cabut flag admin: node scripts/set-admin.mjs <nrp...> [--revoke]
// Butuh SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (env atau .env.local).
import fs from "node:fs";
import path from "node:path";

function loadDotEnv() {
  try {
    const p = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(p)) return;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  } catch { /* abaikan */ }
}
loadDotEnv();

const revoke = process.argv.includes("--revoke");
const nrps = [...new Set(process.argv.slice(2).filter((a) => !a.startsWith("--") && a.trim()))];
if (nrps.length === 0) {
  console.error("Usage: node scripts/set-admin.mjs <nrp...> [--revoke]");
  process.exit(1);
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const { createClient } = await import("@supabase/supabase-js");
const supabase = createClient(url, key);

// 1. Cek siapa yang ada di tabel
const { data: found, error: sErr } = await supabase
  .from("karyawan")
  .select("nrp,nm_karyawan,is_admin")
  .in("nrp", nrps);
if (sErr) {
  console.error("select gagal:", sErr.message);
  process.exit(1);
}
const foundNrps = new Set((found ?? []).map((r) => r.nrp));
for (const n of nrps) {
  if (!foundNrps.has(n)) console.log(`TIDAK KETEMU di karyawan: ${n}`);
}

// 2. Update yang ketemu
if (foundNrps.size > 0) {
  const { error: uErr } = await supabase
    .from("karyawan")
    .update({ is_admin: !revoke })
    .in("nrp", [...foundNrps]);
  if (uErr) {
    console.error("update gagal:", uErr.message);
    process.exit(1);
  }
}
console.log(`${revoke ? "Cabut" : "Set"} admin untuk ${foundNrps.size} NRP:`);
for (const r of found ?? []) console.log(`- ${r.nrp} ${r.nm_karyawan ?? ""}`);
console.log("DONE");
