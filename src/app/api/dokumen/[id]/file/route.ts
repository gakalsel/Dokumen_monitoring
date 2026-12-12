import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireSession } from "@/lib/guards";
import { drivePreviewUrl, driveDirectUrl } from "@/lib/gdrive";

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/file">
) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();
  const { data: doc } = await supabase
    .from("documents")
    .select("file_url, file_name, drive_file_id")
    .eq("id", id)
    .single();

  const isImage = IMAGE_EXT.test(doc?.file_name ?? "");

  // File Drive: URL deterministik & permanen (sama untuk semua user) →
  // aman di-cache CDN/browser agar broadcast ke ribuan karyawan tidak
  // menghantam server berkali-kali. Tidak ada data per-user di respons ini.
  if (doc?.drive_file_id) {
    return NextResponse.json(
      {
        url: drivePreviewUrl(doc.drive_file_id),
        directUrl: isImage ? driveDirectUrl(doc.drive_file_id) : null,
        file_name: doc.file_name,
        via: "drive",
        isImage,
      },
      {
        headers: {
          "Cache-Control":
            "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  }
  if (!doc?.file_url) return NextResponse.json({ error: "Tidak ada file" }, { status: 404 });
  const { data, error } = await supabase.storage.from("dokumen").createSignedUrl(doc.file_url, 3600);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Signed URL unik per request & kedaluwarsa → JANGAN di-cache.
  // (Kalau di-cache, user lain bisa dapat URL yang sudah kedaluwarsa.)
  return NextResponse.json(
    {
      url: data.signedUrl,
      directUrl: isImage ? data.signedUrl : null,
      file_name: doc.file_name,
      via: "supabase",
      isImage,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
