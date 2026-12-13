export type Karyawan = {
  nrp: string;
  id_isafe: string | null;
  source_data: string | null;
  nm_karyawan: string | null;
  nik_ktp: string | null;
  email_karyawan: string | null;
  nm_perusahaan: string | null;
  convert_perusahaan: string | null;
  partner_type: string | null;
  nm_dept: string | null;
  jabatan_karyawan: string | null;
  posisi_karyawan: string | null;
  is_admin: boolean;
};

export type DocumentRow = {
  id: string;
  judul: string;
  nomor_dokumen: string | null;
  kategori: string | null;
  deskripsi: string | null;
  file_url: string | null;
  file_name: string | null;
  drive_file_id: string | null;
  target_depts?: string[] | null;
  target_perusahaan?: string[] | null;
  quiz_wajib?: boolean;
  passing_score?: number | null;
  wajib_baca: boolean;
  created_by_nrp: string | null;
  created_at: string;
  updated_at: string;
  read_at?: string | null;
  total_baca?: number;
  audience?: number;
};

export type PembacaInfo = {
  sudahBaca: Karyawan[];
  belumBaca: Karyawan[];
};
