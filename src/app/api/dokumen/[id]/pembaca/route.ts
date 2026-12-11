import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

const PAGE = 1000;
const KARYAWAN_COLS =
  "nrp,nm_karyawan,nm_dept,nm_perusahaan,jabatan_karyawan,posisi_karyawan";

async function fetchAllKaryawan(supabase: ReturnType<typeof supabaseAdmin>) {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("karyawan")
      .select(KARYAWAN_COLS)
      .order("nrp", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all as {
    nrp: string;
    nm_karyawan: string | null;
    nm_dept: string | null;
    nm_perusahaan: string | null;
    jabatan_karyawan: string | null;
    posisi_karyawan: string | null;
  }[];
}

async function fetchAllReads(
  supabase: ReturnType<typeof supabaseAdmin>,
  documentId: string
) {
  const all: { nrp: string; read_at: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("document_reads")
      .select("nrp, read_at")
      .eq("document_id", documentId)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all;
}

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/pembaca">
) {
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  try {
    const [reads, all] = await Promise.all([
      fetchAllReads(supabase, id),
      fetchAllKaryawan(supabase),
    ]);

    const readNrps = new Set(reads.map((r) => r.nrp));
    const sudahBaca = all.filter((k) => readNrps.has(k.nrp));
    const belumBaca = all.filter((k) => !readNrps.has(k.nrp));

    return NextResponse.json({
      sudahBaca,
      belumBaca,
      totalBaca: sudahBaca.length,
      totalKaryawan: all.length,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal memuat pembaca";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
