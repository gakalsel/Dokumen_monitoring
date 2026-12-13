import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/guards";
import { selectDocuments } from "@/lib/targeting";

/** Acak urutan array (Fisher-Yates). Dipakai agar urutan soal & opsi beda tiap buka. */
function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normStrList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x).trim().toUpperCase()).filter(Boolean) : [];
}

/** Ambil soal kuis (TANPA kunci jawaban) + status pengerjaan user ini. */
export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/dokumen/[id]/kuis">
) {
  const me = await getSessionUser();
  if (me instanceof NextResponse) return me;
  const { id } = await ctx.params;
  const supabase = supabaseAdmin();

  const { data: doc, error: dErr } = await selectDocuments(
    "id, judul, quiz_wajib, passing_score, target_depts, target_perusahaan",
    async (cols) =>
      (await supabase.from("documents").select(cols).eq("id", id).single()) as {
        data: {
          id: string;
          judul: string;
          quiz_wajib: boolean | null;
          passing_score: number | null;
          target_depts: unknown;
          target_perusahaan: unknown;
        } | null;
        error: { message?: string } | null;
      }
  );
  if (dErr || !doc) return NextResponse.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });

  // Hormati target dept/perusahaan (admin lewati).
  if (!me.is_admin) {
    const t = normStrList(doc.target_depts);
    const c = normStrList(doc.target_perusahaan);
    const userDept = (me.nm_dept ?? "").trim().toUpperCase();
    const userComp = (me.nm_perusahaan ?? "").trim().toUpperCase();
    if (!((t.length === 0 || t.includes(userDept)) && (c.length === 0 || c.includes(userComp)))) {
      return NextResponse.json({ error: "Dokumen tidak tersedia untuk Anda" }, { status: 403 });
    }
  }

  const { data: questions } = await supabase
    .from("quiz_questions")
    .select("id, pertanyaan, opsi")
    .eq("document_id", id)
    .order("urutan", { ascending: true });

  const { data: attempt } = await supabase
    .from("quiz_attempts")
    .select("benar, total, skor, lulus, created_at")
    .eq("document_id", id)
    .eq("nrp", me.nrp)
    .maybeSingle();

  const quizWajib = Boolean(doc.quiz_wajib) && (questions?.length ?? 0) > 0;
  if (attempt) {
    return NextResponse.json({
      quizWajib,
      passingScore: doc.passing_score ?? 70,
      sudahMengerjakan: true,
      hasil: attempt,
      totalSoal: questions?.length ?? 0,
      soal: [],
    });
  }

  // Kunci jawaban TIDAK PERNAH dikirim ke client. Opsi dikirim teracak
  // beserta index aslinya agar submit bisa dinilai di server.
  const soal = shuffled(questions ?? []).map((q: { id: string; pertanyaan: string; opsi: unknown }) => {
    const opsiList = Array.isArray(q.opsi) ? q.opsi.map((t) => String(t)) : [];
    const order = shuffled(opsiList.map((_, i) => i));
    return {
      id: q.id,
      pertanyaan: q.pertanyaan,
      opsi: order.map((origIndex) => ({ key: origIndex, teks: opsiList[origIndex] })),
    };
  });

  return NextResponse.json({
    quizWajib,
    passingScore: doc.passing_score ?? 70,
    sudahMengerjakan: false,
    hasil: null,
    totalSoal: soal.length,
    soal,
  });
}
