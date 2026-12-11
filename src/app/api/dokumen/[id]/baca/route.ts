import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";

export async function POST(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/baca">
) {
  const { id } = await ctx.params;
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const nrp = session;

  const supabase = supabaseAdmin();
  // Idempotent: upsert, klik 2x tetap 200
  const { data, error } = await supabase
    .from("document_reads")
    .upsert({ document_id: id, nrp }, { onConflict: "document_id,nrp" })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ read: data });
}
