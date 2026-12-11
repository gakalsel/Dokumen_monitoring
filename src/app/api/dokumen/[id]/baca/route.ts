import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function POST(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/baca">
) {
  const { id } = await ctx.params;
  const store = await cookies();
  const nrp = store.get("nrp")?.value?.trim();
  if (!nrp) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
