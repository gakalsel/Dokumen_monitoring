import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/pembaca">
) {
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  const { data: reads } = await supabase
    .from("document_reads")
    .select("nrp, read_at")
    .eq("document_id", id);

  const readNrps = new Set((reads ?? []).map((r) => r.nrp));
  const { data: all } = await supabase.from("karyawan").select("*").limit(10000);

  const sudahBaca = (all ?? []).filter((k) => readNrps.has(k.nrp));
  const belumBaca = (all ?? []).filter((k) => !readNrps.has(k.nrp));

  return NextResponse.json({ sudahBaca, belumBaca, totalBaca: sudahBaca.length });
}
