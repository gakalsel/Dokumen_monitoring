import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/guards";

/**
 * Kumpulkan jawaban kuis — 1x kesempatan per (dokumen, NRP).
 * Unique constraint di DB + pengecekan di sini menegakkannya
 * (termasuk against double-submit bersamaan).
 * Syarat: user sudah menandai sudah dibaca (document_reads ada).
 */
export async function POST(
  req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/kuis/submit">
) {
  const me = await getSessionUser();
  if (me instanceof NextResponse) return me;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  const body = await req.json().catch(() => null);
  const jawaban = (body?.jawaban ?? {}) as Record<string, unknown>;

  const { data: doc, error: dErr } = await supabase
    .from("documents")
    .select("id, passing_score, quiz_wajib")
    .eq("id", id)
    .single();
  if (dErr || !doc) return NextResponse.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });

  // Sudah pernah mengerjakan? Tolak (1x kesempatan).
  const { data: existing } = await supabase
    .from("quiz_attempts")
    .select("id, skor, lulus, benar, total")
    .eq("document_id", id)
    .eq("nrp", me.nrp)
    .maybeSingle();
  if (existing) {
    return NextResponse.json(
      { error: "Anda sudah menggunakan 1x kesempatan kuis ini.", hasil: existing },
      { status: 403 }
    );
  }

  // Wajib sudah menandai dibaca dulu (alur: baca → tandai → kuis).
  const { data: read } = await supabase
    .from("document_reads")
    .select("id")
    .eq("document_id", id)
    .eq("nrp", me.nrp)
    .maybeSingle();
  if (!read) {
    return NextResponse.json({ error: "Tandai sudah membaca dulu sebelum mengerjakan kuis." }, { status: 403 });
  }

  const { data: questions, error: qErr } = await supabase
    .from("quiz_questions")
    .select("id, opsi, kunci_index")
    .eq("document_id", id)
    .order("urutan", { ascending: true });
  if (qErr) return NextResponse.json({ error: qErr.message }, { status: 500 });
  if (!questions || questions.length === 0) {
    return NextResponse.json({ error: "Dokumen ini tidak memiliki kuis." }, { status: 400 });
  }

  let benar = 0;
  for (const q of questions) {
    const opsiList = Array.isArray(q.opsi) ? q.opsi : [];
    const chosen = Number((jawaban as Record<string, unknown>)[q.id]);
    if (Number.isInteger(chosen) && chosen >= 0 && chosen < opsiList.length && chosen === q.kunci_index) {
      benar++;
    }
  }
  const total = questions.length;
  const skor = Math.round((benar / total) * 100);
  const passing = Number(doc.passing_score ?? 70);
  const lulus = skor >= passing;

  const { data: saved, error: sErr } = await supabase
    .from("quiz_attempts")
    .insert({ document_id: id, nrp: me.nrp, benar, total, skor, lulus })
    .select("benar, total, skor, lulus, created_at")
    .single();
  if (sErr) {
    // Kemungkinan race double-submit: unique constraint menangkapnya.
    if (String(sErr.message).toLowerCase().includes("duplicate") || (sErr as { code?: string }).code === "23505") {
      return NextResponse.json(
        { error: "Anda sudah menggunakan 1x kesempatan kuis ini." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: sErr.message }, { status: 500 });
  }

  return NextResponse.json({
    hasil: saved,
    passing,
    message: lulus ? "Selamat! Anda lulus kuis pemahaman." : "Belum lulus. Pelajari lagi dokumennya.",
  });
}
