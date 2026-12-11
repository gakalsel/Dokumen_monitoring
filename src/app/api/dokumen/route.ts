import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const supabase = supabaseAdmin();
  const { data: docs, error } = await supabase
    .from("documents")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { count: totalKaryawan } = await supabase
    .from("karyawan")
    .select("*", { count: "exact", head: true });

  const ids = (docs ?? []).map((d) => d.id);
  let counts: Record<string, number> = {};
  if (ids.length > 0) {
    // document_reads bisa >1000 baris: ambil per halaman
    for (let from = 0; ; from += 1000) {
      const { data: reads, error: rErr } = await supabase
        .from("document_reads")
        .select("document_id")
        .in("document_id", ids)
        .range(from, from + 999);
      if (rErr) break;
      if (!reads || reads.length === 0) break;
      for (const r of reads) {
        counts[r.document_id] = (counts[r.document_id] ?? 0) + 1;
      }
      if (reads.length < 1000) break;
    }
  }

  const result = (docs ?? []).map((d) => ({
    ...d,
    total_baca: counts[d.id] ?? 0,
  }));
  return NextResponse.json({ dokumen: result, totalKaryawan: totalKaryawan ?? 0 });
}

export async function POST(req: Request) {
  const store = await cookies();
  const nrp = store.get("nrp")?.value;
  if (!nrp) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await req.formData();
  const judul = String(form.get("judul") ?? "").trim();
  const nomor_dokumen = String(form.get("nomor_dokumen") ?? "").trim() || null;
  const kategori = String(form.get("kategori") ?? "").trim() || null;
  const deskripsi = String(form.get("deskripsi") ?? "").trim() || null;
  const file = form.get("file") as File | null;

  if (!judul) return NextResponse.json({ error: "Judul wajib diisi" }, { status: 400 });

  const supabase = supabaseAdmin();
  let file_url: string | null = null;
  let file_name: string | null = null;

  if (file && file.size > 0) {
    file_name = file.name;
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${crypto.randomUUID()}-${safe}`;
    const buf = Buffer.from(await file.arrayBuffer());
    const { error: upErr } = await supabase.storage
      .from("dokumen")
      .upload(path, buf, { contentType: file.type || "application/octet-stream" });
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
    file_url = path;
  }

  const { data, error } = await supabase
    .from("documents")
    .insert({ judul, nomor_dokumen, kategori, deskripsi, file_url, file_name, created_by_nrp: nrp })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ dokumen: data });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  const supabase = supabaseAdmin();
  const { data: doc } = await supabase.from("documents").select("file_url").eq("id", id).single();
  if (doc?.file_url) {
    await supabase.storage.from("dokumen").remove([doc.file_url]);
  }
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
