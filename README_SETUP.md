# Setup SIRDOK (Sistem Informasi Read Dokumen) — Next.js + Supabase + Vercel + GitHub

Repo: https://github.com/gakalsel/Dokumen_monitoring (private)
Folder lokal: `D:\Dokumen_Monitor` (saat ini kosong, belum git repo)
Stack yang dipilih: Next.js (App Router) + Supabase + Vercel
Status cek mesin kamu:
- Node v24.19.0 OK, npm 12.0.2 OK, Git 2.51 OK, Vercel CLI 69.0.0 OK
- Vercel CLI: **Logged out** → harus `vercel login`
- Folder: **belum `git init` / belum clone**

---

## 1. GitHub — hubungkan folder lokal ke repo private

Repo kamu 404 saat dibuka tanpa login = wajar untuk repo private. Pilih SALAH SATU:

### Opsi A — Clone fresh (disarankan, karena folder masih kosong)
```powershell
cd D:\
# hapus / kosongkan D:\Dokumen_Monitor dulu jika berisi file setup sementara, atau clone ke nama lain lalu pindah
git clone https://github.com/gakalsel/Dokumen_monitoring.git
cd Dokumen_monitoring
```
Git akan minta login browser / Personal Access Token (PAT). Buat PAT di GitHub > Settings > Developer settings > PAT (classic) dengan scope `repo`.

### Opsi B — Jadikan folder ini sebagai repo yang terhubung
```powershell
cd D:\Dokumen_Monitor
git init -b main
git remote add origin https://github.com/gakalsel/Dokumen_monitoring.git
git add .gitignore .env.local.example README_SETUP.md
git commit -m "chore: initial setup files"
git push -u origin main
```
Jika `push` ditolak karena repo GitHub sudah ada isinya, lakukan `git pull --rebase origin main` dulu.

> Jangan commit file `.env.local` asli. Yang dicommit hanya `.env.local.example`.

---

## 2. Supabase — siapkan kunci + tabel

Kamu sudah punya project Supabase. Ambil 3 nilai ini:

1. Buka https://supabase.com/dashboard → pilih project → **Project Settings > API**
2. Salin:
   - `Project URL` → jadi `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → jadi `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → jadi `SUPABASE_SERVICE_ROLE_KEY` (rahasia!)

3. Buat file lokal:
```powershell
cd D:\Dokumen_Monitor
copy .env.local.example .env.local
# lalu isi dengan notepad
notepad .env.local
```

4. Jalankan SQL ini di **Supabase Dashboard > SQL Editor** untuk pondasi Dokumen Monitoring (sesuaikan nanti setelah kamu jelaskan fitur):

```sql
-- Tabel dokumen
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  nomor_dokumen text,
  kategori text,
  status text not null default 'draft'
    check (status in ('draft','diajukan','disetujui','ditolak','kadaluarsa')),
  file_url text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Riwayat / log monitoring
create table if not exists public.document_logs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade,
  aksi text not null,
  catatan text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);

-- Aktifkan RLS
alter table public.documents enable row level security;
alter table public.document_logs enable row level security;

-- Policy sementara (DEV ONLY — longgarkan dulu, ketatkan setelah Auth jadi)
-- Hapus / ganti setelah login Supabase Auth terpasang!
drop policy if exists "dev_all_documents" on public.documents;
create policy "dev_all_documents" on public.documents
  for all using (true) with check (true);

drop policy if exists "dev_all_logs" on public.document_logs;
create policy "dev_all_logs" on public.document_logs
  for all using (true) with check (true);

-- Storage bucket untuk file (jalankan sekali)
insert into storage.buckets (id, name, public)
values ('dokumen', 'dokumen', false)
on conflict (id) do nothing;
```

> Catatan: `service_role` bisa bypass RLS. `anon` key tunduk pada RLS. Jadi policy di atas penting untuk testing awal.

---

## 3. Vercel — hubungkan ke GitHub (auto-deploy)

1. Login dulu dari lokal:
```powershell
npx vercel login
npx vercel whoami
```
2. Di web https://vercel.com → **Add New > Project > Import** → pilih repo `gakalsel/Dokumen_monitoring` (kasih akses Vercel ke repo private saat diminta).
3. Framework Preset: **Next.js**. Biarkan Build Command default (`next build`).
4. Di **Environment Variables**, masukkan 3 variabel yang sama seperti `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - (+ `NEXT_PUBLIC_APP_URL` = URL vercel kamu, mis. `https://dokumen-monitoring.vercel.app`)
5. Deploy. Setiap `git push` ke `main` akan auto-deploy. Preview deploy untuk tiap Pull Request otomatis.

Untuk link project ke folder lokal (agar `vercel env pull` bisa dipakai):
```powershell
npx vercel link
npx vercel env pull .env.local
```

---

## 4. Scaffolding Next.js (langkah coding pertama — BELUM dijalankan)

Setelah Git + Supabase + Vercel beres, baru jalankan ini. Saya sengaja belum menjalankannya agar kamu konfirmasi dulu isi repo GitHub-mu (kosong atau sudah ada template?):

```powershell
cd D:\Dokumen_Monitor
# Jika repo GitHub masih kosong total:
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
# Lalu:
npm install @supabase/supabase-js @supabase/ssr
npm run dev
# buka http://localhost:3000
```

Jika repo GitHub ternyata SUDAH ada template/coding, jangan `create-next-app` — kabari saya, saya akan sesuaikan instalasi dari `package.json` yang ada (`npm install` saja).

Struktur yang akan kita pakai:
```
src/
  app/
    layout.tsx
    page.tsx
    (auth)/login/page.tsx
    dokumen/page.tsx
    api/dokumen/route.ts
  lib/supabase/
    client.ts      # browser client
    server.ts      # server client (SSR + cookies)
    middleware.ts  # refresh session
  components/
  types/
```

---

## 5. Checklist sebelum kamu mulai coding

- [ ] `git clone` atau `git init + remote` beres, `git push` ke `Dokumen_monitoring` sukses
- [ ] `.env.local` terisi dan TIDAK ke-commit (`git check-ignore .env.local` harus output `.env.local`)
- [ ] SQL tabel `documents` + `document_logs` + bucket `dokumen` sudah dijalankan di Supabase
- [ ] `npx vercel login` + `whoami` sukses, project Vercel sudah import dari GitHub + env vars terisi
- [ ] `npm run dev` jalan lokal, `npx vercel --prod` / auto-deploy dari GitHub jalan

Kirim ke saya jika sudah sampai mana + screenshot error kalau ada, plus jawaban 2 hal ini agar saya bisa siapkan skema & halaman yang tepat:
1. Fitur utama Dokumen Monitoring: upload file? approval? tracking status? peran user (admin/staf)?
2. Auth pakai apa: Supabase Auth (email/password) atau login sederhana dulu?
