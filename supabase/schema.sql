-- Dokumen Monitoring schema (MVP)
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

alter table public.karyawan enable row level security;
alter table public.documents enable row level security;
alter table public.document_reads enable row level security;

drop policy if exists "dev_all" on public.karyawan;
create policy "dev_all" on public.karyawan for all using (true) with check (true);
drop policy if exists "dev_all" on public.documents;
create policy "dev_all" on public.documents for all using (true) with check (true);
drop policy if exists "dev_all" on public.document_reads;
create policy "dev_all" on public.document_reads for all using (true) with check (true);

insert into storage.buckets (id, name, public)
values ('dokumen', 'dokumen', false)
on conflict (id) do nothing;
