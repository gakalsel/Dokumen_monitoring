import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/file">
) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();
  const { data: doc } = await supabase.from("documents").select("file_url, file_name").eq("id", id).single();
  if (!doc?.file_url) return NextResponse.json({ error: "Tidak ada file" }, { status: 404 });
  const { data, error } = await supabase.storage.from("dokumen").createSignedUrl(doc.file_url, 3600);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ url: data.signedUrl, file_name: doc.file_name });
}
