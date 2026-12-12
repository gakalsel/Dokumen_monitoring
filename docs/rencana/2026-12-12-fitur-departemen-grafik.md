# Backlog SIRDOK — dicatat 12 Des 2026, **DIKERJAKAN 13 Des 2026** ✅

## 1. Dokumen per departemen (akses dibatasi per dept)

**Kebutuhan:** dokumen tertentu hanya boleh diakses departemen tertentu.

**Keputusan desain (final, wajib diikuti saat eksekusi):**
- Kolom `documents.target_depts TEXT[]`, **`NULL atau array kosong = "Semua Departemen"`**. Dokumen lama (dibuat sebelum fitur ini) otomatis berarti semua dept → perhitungan grafik lama tidak rusak.
- Index: `CREATE INDEX idx_documents_target_depts ON documents USING GIN (target_depts)` agar filter `WHERE target_depts @> ARRAY[dept]` tetap cepat saat dokumen banyak.
- Filter di server: `/api/baca` dan `/api/dokumen` hanya kembalikan dokumen yang `target_depts IS NULL OR target_depts = '{}' OR target_depts @> ARRAY[user_dept]`. Admin (`is_admin`) bypass — lihat semua.
- **Aturan denominator grafik kepatuhan** (agar tidak menyesatkan): untuk dokumen bertarget, penyebut = headcount dept yang ditarget saja; untuk dokumen "semua", penyebut = seluruh karyawan. Endpoint ringkasan-dept wajib menerima parameter ini, bukan hitung rata.
- UI Monitoring (admin): multi-select dept + opsi "Semua Departemen" (default, menyimpan NULL).
- Prasyarat: normalisasi `nm_dept` (cek ejaan ganda seperti "PLT" vs "Plant") + endpoint `GET /api/departemen` (distinct). Buat daftar resmi dept sebelum fitur jalan.

**Urutan kerja saat eksekusi:** migrasi kolom + index GIN → endpoint dept → filter API → UI pilih dept → endpoint ringkasan-dept dengan aturan denominator → uji user beda dept + uji dokumen lama.

## Mitigasi broadcast Drive (diterapkan 12 Des 2026)

**Risiko:** 1 dokumen penting dibuka 8.095 karyawan serentak → pratinjau menumpuk. Untungnya arsitektur kita sudah hemat: API tidak mem-proxy file — browser langsung ke `drive.google.com` (URL deterministik). Yang menumpuk hanya endpoint `/api/dokumen/[id]/file` (lookup 1 baris + rakit URL).

**Yang diterapkan:**
- Respons Drive di-cache CDN: `Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`. Aman karena URL identik untuk semua sesi (tidak ada data per-user di respons ini).
- Respons Supabase signed-URL **dilarang cache** (`private, no-store`) — URL unik per request & kedaluwarsa 1 jam; kalau di-cache, user lain dapat URL mati.
- Batas realistis: bila 1 file menjadi viral hingga kena kuota unduh harian Google ("Download quota exceeded"), fallback-nya adalah mengandalkan salinan cadangan Supabase — opsi darurat: tombol "unduh via server" bisa ditambah bila kejadian.
- Operasional saat broadcast besar: umumkan bertahap per dept/shift bila memungkinkan, dan pastikan file PDF sudah dikompres (<2 MB) sebelum broadcast.

## 2. Grafik Sudah/Belum baca di Monitoring

**Kebutuhan:** daftar polos Sudah/Belum membaca diganti/didampingi grafik.

**Desain yang disarankan (tanpa library tambahan, biar tetap ringan):**
- Donut SVG di atas modal: proporsi Sudah vs Belum + angka tengah (dibuat dari angka count yang sudah ada, tanpa fetch baru).
- Bar horizontal per departemen: butuh endpoint ringkasan baru `GET /api/dokumen/[id]/ringkasan-dept` → `{ dept, sudah, belum }[]` (hitung di server, bukan narik 8.000 baris).
- Daftar nama tetap ada di bawah grafik (tab seperti sekarang) untuk audit detail.
- Warna ikut tema merah yang dipakai sekarang (merah = belum, hijau/emerald = sudah).

**Urutan kerja saat eksekusi:** endpoint ringkasan-dept → komponen Donut SVG → komponen BarDept → pasang di modal pembaca.
