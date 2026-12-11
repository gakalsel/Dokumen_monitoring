# Dokumen Monitoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Website monitoring dokumen dengan login NRP, halaman Monitoring (CRUD + lihat siapa membaca) dan halaman Baca Dokumen (unread di atas, popup detail + preview + tandai dibaca).

**Architecture:** Next.js App Router + Supabase (Postgres + Auth custom NRP + Storage untuk file). Session disimpan di httpOnly cookie (NRP). RLS dimatikan sementara untuk MVP dengan service_role di server, diketatkan setelah stabil.

**Tech Stack:** Next.js 14+ (TypeScript, Tailwind, App Router), @supabase/supabase-js + @supabase/ssr, Supabase Storage bucket `dokumen`, Vercel hosting, GitHub auto-deploy.

**Spec:** Permintaan user 11-Des-2026 — repo kosong total, inject dari `inject/tbu_karyawan.csv` (8095 baris, kolom: nrp,site_id,id_isafe,source_data,nm_karyawan,nik_ktp,email_karyawan,nm_perusahaan,convert_perusahaan,partner_type,nm_dept,jabatan_karyawan,posisi_karyawan), login NRP, menu Monitoring + Read Dokumen, `inject/` tidak boleh di-push.

## Global Constraints

- `inject/` dan `*.csv` TIDAK BOLEH ke-commit — sudah ada di `.gitignore`. Setiap task yang menyentuh CSV harus verifikasi `git status --porcelain` tidak menampilkan `inject/`.
- NRP adalah identitas login — kolom `karyawan.nrp TEXT PRIMARY KEY`, login case-sensitive trim.
- Urutan list Baca Dokumen: belum dibaca di atas, sudah dibaca di bawah — dijamin oleh `ORDER BY read_at NULLS FIRST, created_at DESC`.
- File dokumen disimpan di Supabase Storage bucket `dokumen`, kolom `documents.file_url` menyimpan path, bukan base64.
- Jangan pernah expose `SUPABASE_SERVICE_ROLE_KEY` ke client (tanpa prefix `NEXT_PUBLIC_`).

## Review Focus

- NRP dengan spasi / leading-zero hilang (Excel sering memotong `00123` jadi `123`) — login harus trim dan cocok persis, tampilkan pesan "NRP tidak terdaftar" yang jelas.
- `nik_ktp` di CSV rusak format ilmiah (`6.30204E+15`) — import harus simpan sebagai teks asli, jangan konversi numerik, jangan jadikan kunci.
- File PDF besar / nama file ganda — upload harus rename unik (`dokumen/<uuid>-<namafile>`), preview harus jalan untuk PDF/gambar.
- Tandai-dibaca diklik 2x / 2 tab bersamaan — harus idempotent via `UNIQUE(document_id, nrp)` + upsert, tidak boleh error 500.
- Hapus dokumen yang sudah dibaca banyak orang — harus konfirmasi + cascade hapus `document_reads` + file storage, jangan orphan.

---

### Task 1: Scaffold Next.js + Supabase client + wiring Git/Vercel

**Files:**
- Create: `package.json`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/middleware.ts`
- Modify: `.gitignore` (sudah ada `inject/`), `.env.local.example` (sudah ada)
- Test: manual `npm run dev` + `npm run build`

**Interfaces:**
- Consumes: `.env.local` (SUPABASE_URL, ANON_KEY, SERVICE_ROLE_KEY)
- Produces: `supabaseBrowser()` di `lib/supabase/client.ts`, `supabaseServer()` di `lib/supabase/server.ts` — dipakai semua task berikutnya.

- [ ] **Step 1: Scaffold Next.js di folder yang sudah ada**
Run: `npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --no-git` (jawab No untuk git karena remote akan dipasang manual). Expected: `src/app/page.tsx` ada.
- [ ] **Step 2: Install Supabase + CSV deps**
Run: `npm install @supabase/supabase-js @supabase/ssr papaparse` + `npm install -D @types/papaparse`. Expected: `package.json` berisi ketiganya.
- [ ] **Step 3: Tulis `client.ts` (browser) dan `server.ts` (server + cookies)**
Signature: `export function supabaseBrowser()` dan `export function supabaseServer()` (async, pakai `cookies()` dari `next/headers`). Gunakan ANON untuk client, SERVICE_ROLE hanya di server actions.
- [ ] **Step 4: Verifikasi dev + build**
Run: `npm run dev` → buka `http://localhost:3000` PASS, lalu `npm run build` PASS tanpa error env.
- [ ] **Step 5: Git init + push awal**
Run: `git init -b main; git remote add origin https://github.com/gakalsel/Dokumen_monitoring.git; git add .; git status --porcelain` — Expected: tidak ada `inject/` / `.env.local` di daftar. Lalu `git commit -m "chore: scaffold nextjs + supabase"` + `git push -u origin main`.
- [ ] **Step 6: Commit**
Sudah di Step 5 (satu commit saja untuk scaffold).

### Task 2: Skema DB + script inject karyawan

**Files:**
- Create: `supabase/schema.sql`, `scripts/import-karyawan.mjs`, `src/types/db.ts`
- Test: `node scripts/import-karyawan.mjs --dry-run`

**Interfaces:**
- Consumes: `inject/tbu_karyawan.csv`, `SUPABASE_SERVICE_ROLE_KEY`
- Produces: tabel `karyawan`, `documents`, `document_reads`; fungsi `importKaryawan()` dipakai sekali saat setup.

SQL (`supabase/schema.sql`):
```sql
create table if not exists public.karyawan (
  nrp text primary key,
  site_id text, id_isafe text, source_data text,
  nm_karyawan text, nik_ktp text, email_karyawan text,
  nm_perusahaan text, convert_perusahaan text, partner_type text,
  nm_dept text, jabatan_karyawan text, posisi_karyawan text,
  is_admin boolean default false,
  created_at timestamptz default now()
);
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  judul text not null, nomor_dokumen text, kategori text, deskripsi text,
  file_url text, file_name text,
  wajib_baca boolean default true,
  created_by_nrp text references public.karyawan(nrp),
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists public.document_reads (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade not null,
  nrp text references public.karyawan(nrp) on delete cascade not null,
  read_at timestamptz default now(),
  unique(document_id, nrp)
);
alter table public.karyawan enable row level security;
alter table public.documents enable row level security;
alter table public.document_reads enable row level security;
-- DEV ONLY: buka semua, ketatkan setelah auth stabil
drop policy if exists "dev_all" on public.karyawan; create policy "dev_all" on public.karyawan for all using (true) with check (true);
drop policy if exists "dev_all" on public.documents; create policy "dev_all" on public.documents for all using (true) with check (true);
drop policy if exists "dev_all" on public.document_reads; create policy "dev_all" on public.document_reads for all using (true) with check (true);
insert into storage.buckets (id, name, public) values ('dokumen','dokumen', false) on conflict (id) do nothing;
```

- [ ] **Step 1: Tulis `supabase/schema.sql` persis seperti di atas**
- [ ] **Step 2: Jalankan di Supabase Dashboard > SQL Editor** — Expected: 3 tabel + bucket `dokumen` tercipta.
- [ ] **Step 3: Tulis `scripts/import-karyawan.mjs`** — baca CSV dengan `papaparse` + `fs`, simpan SEMUA kolom sebagai string (jangan `Number()` agar `nik_ktp` `6.30204E+15` tidak rusak), trim `nrp`, upsert batch 500 via service_role `supabase.from('karyawan').upsert(rows, {onConflict:'nrp'})`. Dukung flag `--dry-run` (hanya hitung, tidak tulis).
- [ ] **Step 4: Dry run**
Run: `node scripts/import-karyawan.mjs --dry-run` — Expected: `rows=8095` tanpa error.
- [ ] **Step 5: Import asli**
Run: `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-karyawan.mjs` — Expected: `upserted=8095`. Verifikasi di Supabase Table Editor: `select count(*) from karyawan` = 8095.
- [ ] **Step 6: Commit**
```bash
git add supabase/schema.sql scripts/import-karyawan.mjs src/types/db.ts
git commit -m "feat: schema dokumen + import karyawan"
```

### Task 3: Login NRP + session + guard

**Files:**
- Create: `src/app/login/page.tsx`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/me/route.ts`
- Modify: `src/middleware.ts` (redirect `/` → `/login` jika cookie `nrp` kosong, redirect `/login` → `/baca` jika sudah login)
- Test: login NRP valid + invalid

**Interfaces:**
- Consumes: `supabaseServer()`, tabel `karyawan`
- Produces: cookie `nrp` (httpOnly), `GET /api/auth/me -> {karyawan}` — dipakai guard semua halaman.

- [ ] **Step 1: Tulis `POST /api/auth/login`** — body `{nrp: string}`, trim, `select * from karyawan where nrp = ? single()`. Jika ketemu: `cookies().set('nrp', nrp, {httpOnly:true, path:'/', maxAge: 86400*7})` + return karyawan. Jika tidak: 404 `{error:'NRP tidak terdaftar'}`.
- [ ] **Step 2: Tulis halaman `login`** — input NRP + button Masuk, fetch ke API, error message jelas, redirect ke `/baca` saat sukses.
- [ ] **Step 3: Tulis `middleware.ts`** — lindungi `/`, `/monitoring`, `/baca`; biarkan `/login` + `/api/auth/*` publik.
- [ ] **Step 4: Verifikasi manual**
Run: `npm run dev`, login NRP `1003` (MIFTAHUDIN) → masuk; login `999999` → error. Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add src/app/login src/app/api/auth src/middleware.ts
git commit -m "feat: login NRP + session"
```

### Task 4: Monitoring — tambah/hapus dokumen + lihat siapa membaca

**Files:**
- Create: `src/app/monitoring/page.tsx`, `src/app/api/dokumen/route.ts` (GET, POST, DELETE), `src/app/api/dokumen/[id]/pembaca/route.ts`
- Test: tambah dokumen + hapus + lihat pembaca

**Interfaces:**
- Consumes: session `nrp` dari cookie, bucket `dokumen`
- Produces: `GET /api/dokumen -> {dokumen, totalKaryawan, totalBaca}[]`, `GET /api/dokumen/[id]/pembaca -> {sudahBaca: karyawan[], belumBaca: karyawan[]}`.

- [ ] **Step 1: Tulis `POST /api/dokumen`** — terima `FormData {judul, nomor_dokumen, kategori, deskripsi, file}`, upload ke `dokumen/<uuid>-<filename>`, insert ke `documents` dengan `created_by_nrp` dari cookie. Return row baru.
- [ ] **Step 2: Tulis `GET /api/dokumen`** — join hitung `document_reads` per dokumen + `count karyawan` untuk progress `%`.
- [ ] **Step 3: Tulis `DELETE /api/dokumen?id=`** — hapus file storage + row (cascade hapus reads). Wajib konfirmasi di UI.
- [ ] **Step 4: Tulis halaman `monitoring`** — tabel (Judul, Kategori, Tgl, Dibaca x/8095 + progress bar, Aksi: Detail/Hapus), form tambah (modal), klik baris → drawer daftar Sudah/Belum baca.
- [ ] **Step 5: Verifikasi** — tambah 1 PDF dummy → muncul; hapus → hilang; klik detail → daftar pembaca benar.
- [ ] **Step 6: Commit**
```bash
git add src/app/monitoring src/app/api/dokumen
git commit -m "feat: monitoring CRUD + daftar pembaca"
```

### Task 5: Baca Dokumen — unread di atas, popup detail + preview + tandai dibaca

**Files:**
- Create: `src/app/baca/page.tsx`, `src/components/DokumenDetailModal.tsx`, `src/app/api/dokumen/[id]/baca/route.ts` (POST)
- Test: urutan unread-first + tandai dibaca idempotent

**Interfaces:**
- Consumes: `GET /api/dokumen` + `read_at` per NRP login
- Produces: `POST /api/dokumen/[id]/baca {nrp} -> {read_at}` (upsert onConflict `document_id,nrp`).

Query inti (server):
```sql
select d.*, r.read_at from documents d
left join document_reads r on r.document_id = d.id and r.nrp = $login_nrp
order by r.read_at nulls first, d.created_at desc;
```

- [ ] **Step 1: Tulis `POST /api/dokumen/[id]/baca`** — upsert `(document_id, nrp)` dari cookie. Klik 2x harus tetap 200 (idempotent).
- [ ] **Step 2: Tulis halaman `baca`** — fetch query di atas, badge `Belum dibaca` (kuning) di atas / `Sudah` (hijau) di bawah, search judul + filter kategori + filter status.
- [ ] **Step 3: Tulis `DokumenDetailModal.tsx`** — props `{dokumen, readAt, onTandaiBaca}`, tampilkan metadata + preview (`<embed>` untuk PDF / `<img>` untuk gambar / link download untuk lainnya) via signed URL Supabase Storage, tombol `Tandai sudah dibaca` (disabled jika sudah).
- [ ] **Step 4: Verifikasi** — user baru lihat semua kuning di atas; klik tandai → pindah ke bawah hijau; refresh tetap hijau; klik 2x tidak error.
- [ ] **Step 5: Commit**
```bash
git add src/app/baca src/components/DokumenDetailModal.tsx src/app/api/dokumen
git commit -m "feat: baca dokumen unread-first + tandai dibaca"
```

### Task 6: Vercel deploy + hardening

**Files:**
- Modify: `vercel.json` (jika perlu), Supabase policies (ketatkan setelah MVP)
- Test: `npm run build` + deploy preview

- [ ] **Step 1: `npx vercel link` + `npx vercel env pull`** — pastikan env production terisi 3 key Supabase.
- [ ] **Step 2: Push + auto-deploy** — `git push origin main`, cek Vercel dashboard deploy sukses, buka URL produksi, login NRP + tandai baca jalan.
- [ ] **Step 3: Catat hardening backlog (tidak dikerjakan sekarang)** — tambah `is_admin` untuk batasi tambah/hapus hanya admin, tambah PIN selain NRP, ganti DEV policy jadi per-user.
- [ ] **Step 4: Commit terakhir jika ada perubahan config**
```bash
git add vercel.json
git commit -m "chore: vercel production wiring" || echo "nothing to commit"
```
