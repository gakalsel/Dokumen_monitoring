# Backlog SIRDOK — dicatat 12 Des 2026 (belum dikerjakan)

## 1. Dokumen per departemen (akses dibatasi per dept)

**Kebutuhan:** dokumen tertentu hanya boleh diakses departemen tertentu.

**Desain yang disarankan:**
- Tambah kolom `documents.target_depts TEXT[] DEFAULT '{}'` — kosong = semua dept boleh (default sekarang, tidak merusak data lama).
- Dept diambil dari `karyawan.nm_dept` milik user login; admin (`is_admin`) selalu bisa lihat semua.
- Filter di server: `/api/baca` dan `/api/dokumen` hanya kembalikan dokumen yang `target_depts`-nya kosong atau berisi dept user.
- UI Monitoring (admin): multi-select dept saat tambah/edit dokumen. Daftar dept diambil dari endpoint baru `GET /api/departemen` (distinct `nm_dept` dari tabel karyawan).
- Catatan: nilai `nm_dept` dari CSV perlu dinormalisasi dulu (cek ejaan ganda seperti "PLT" vs "Plant"). Buat daftar resmi dept sebelum fitur jalan.

**Urutan kerja saat eksekusi:** migrasi kolom → endpoint dept → filter API → UI pilih dept → uji user beda dept.

## 2. Grafik Sudah/Belum baca di Monitoring

**Kebutuhan:** daftar polos Sudah/Belum membaca diganti/didampingi grafik.

**Desain yang disarankan (tanpa library tambahan, biar tetap ringan):**
- Donut SVG di atas modal: proporsi Sudah vs Belum + angka tengah (dibuat dari angka count yang sudah ada, tanpa fetch baru).
- Bar horizontal per departemen: butuh endpoint ringkasan baru `GET /api/dokumen/[id]/ringkasan-dept` → `{ dept, sudah, belum }[]` (hitung di server, bukan narik 8.000 baris).
- Daftar nama tetap ada di bawah grafik (tab seperti sekarang) untuk audit detail.
- Warna ikut tema merah yang dipakai sekarang (merah = belum, hijau/emerald = sudah).

**Urutan kerja saat eksekusi:** endpoint ringkasan-dept → komponen Donut SVG → komponen BarDept → pasang di modal pembaca.
