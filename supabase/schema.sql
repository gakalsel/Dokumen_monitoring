-- Dokumen Monitoring schema (MVP)
create table if not exists public.karyawan (
  nrp text primary key,
  id_isafe text, source_data text,
  nm_karyawan text, nik_ktp text, email_karyawan text,
  nm_perusahaan text, convert_perusahaan text, partner_type text,
  nm_dept text, jabatan_karyawan text, posisi_karyawan text,
  is_admin boolean default false,
  created_at timestamptz default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  judul text not null,
  nomor_dokumen text,
  kategori text,
  deskripsi text,
  file_url text,
  file_name text,
  wajib_baca boolean default true,
  created_by_nrp text references public.karyawan(nrp),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.document_reads (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade not null,
  nrp text references public.karyawan(nrp) on delete cascade not null,
  read_at timestamptz default now(),
  unique(document_id, nrp)
);

-- Link file Google Drive (upload via Drive API, Supabase cuma simpan ID).
-- Untuk database yang SUDAH ADA, jalankan baris ini di SQL Editor:
--   alter table public.documents add column if not exists drive_file_id text;
alter table public.documents add column if not exists drive_file_id text;

-- Target departemen & perusahaan: NULL/kosong = SEMUA boleh (dokumen lama otomatis begitu).
-- Untuk database yang SUDAH ADA, jalankan 4 baris ini di SQL Editor:
--   alter table public.documents add column if not exists target_depts text[];
--   alter table public.documents add column if not exists target_perusahaan text[];
--   create index if not exists idx_documents_target_depts on public.documents using gin (target_depts);
--   create index if not exists idx_documents_target_perusahaan on public.documents using gin (target_perusahaan);
alter table public.documents add column if not exists target_depts text[];
alter table public.documents add column if not exists target_perusahaan text[];
create index if not exists idx_documents_target_depts on public.documents using gin (target_depts);
create index if not exists idx_documents_target_perusahaan on public.documents using gin (target_perusahaan);

-- Kuis pemahaman (1 dokumen boleh punya banyak soal, tiap user 1x kesempatan).
-- Untuk database yang SUDAH ADA, jalankan blok ini di SQL Editor:
--   alter table public.documents add column if not exists quiz_wajib boolean default false;
--   alter table public.documents add column if not exists passing_score int default 70;
--   create table if not exists public.quiz_questions (...);
--   create table if not exists public.quiz_attempts (...);
alter table public.documents add column if not exists quiz_wajib boolean default false;
alter table public.documents add column if not exists passing_score int default 70;

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade not null,
  pertanyaan text not null,
  opsi jsonb not null default '[]',
  kunci_index int not null default 0,
  urutan int not null default 0,
  created_at timestamptz default now()
);
create index if not exists idx_quiz_questions_doc on public.quiz_questions(document_id);

-- 1 baris per (dokumen, nrp): unique constraint menegakkan "1x kesempatan"
-- bahkan jika ada double-submit bersamaan.
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade not null,
  nrp text references public.karyawan(nrp) on delete cascade not null,
  benar int not null default 0,
  total int not null default 0,
  skor int not null default 0,
  lulus boolean not null default false,
  created_at timestamptz default now(),
  unique(document_id, nrp)
);
create index if not exists idx_quiz_attempts_doc on public.quiz_attempts(document_id);

alter table public.karyawan enable row level security;
alter table public.documents enable row level security;
alter table public.document_reads enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;

-- KUNCI: cabut policy DEV yang longgar. Tanpa policy, peran anon/authenticated
-- DITOLAK total (deny by default); service_role (dipakai server) tetap bypass RLS.
-- Jalankan blok ini di SQL Editor untuk mengunci database yang sudah ada:
drop policy if exists "dev_all" on public.karyawan;
drop policy if exists "dev_all" on public.documents;
drop policy if exists "dev_all" on public.document_reads;
-- (Jangan buat policy pengganti — semua akses lewat server dengan service_role.)

insert into storage.buckets (id, name, public)
values ('dokumen', 'dokumen', false)
on conflict (id) do nothing;
