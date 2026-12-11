import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const store = await cookies();
  const nrp = store.get("nrp")?.value?.trim();
  if (!nrp) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = supabaseAdmin();
  const { data: docs, error } = await supabase.from("documents").select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: reads } = await supabase
    .from("document_reads")
    .select("document_id, read_at")
    .eq("nrp", nrp);

  const map = new Map((reads ?? []).map((r) => [r.document_id, r.read_at]));
  const rows = (docs ?? [])
    .map((d) => ({ ...d, read_at: map.get(d.id) ?? null }))
    .sort((a, b) => {
      // belum dibaca dulu
      if (!a.read_at && b.read_at) return -1;
      if (a.read_at && !b.read_at) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  return NextResponse.json({ dokumen: rows });
}
