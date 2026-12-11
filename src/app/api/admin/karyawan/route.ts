import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, sanitizeLike } from "@/lib/guards";

const COLS =
  "nrp,nm_karyawan,nm_dept,nm_perusahaan,jabatan_karyawan,posisi_karyawan,is_admin";

/** Daftar karyawan untuk Kelola Akses (khusus admin). */
export async function GET(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const u = new URL(req.url);
  const q = sanitizeLike(u.searchParams.get("q") ?? "");
  const page = Math.max(1, Number(u.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(
    100,
    Math.max(10, Number(u.searchParams.get("limit") ?? 20) || 20)
  );
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const supabase = supabaseAdmin();
  let query = supabase
    .from("karyawan")
    .select(COLS, { count: "exact" })
    .order("nm_karyawan", { ascending: true })
    .range(from, to);
  if (q) {
    const like = `%${q}%`;
    query = query.or(`nrp.ilike.${like},nm_karyawan.ilike.${like},nm_dept.ilike.${like}`);
  }
  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const total = count ?? 0;
  return NextResponse.json({
    rows: data ?? [],
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

/** Set / cabut flag admin (khusus admin). Tidak bisa cabut diri sendiri. */
export async function PATCH(req: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const body = await req.json().catch(() => null);
  const nrp = String(body?.nrp ?? "").trim();
  const is_admin = body?.is_admin === true;
  if (!nrp) return NextResponse.json({ error: "NRP wajib diisi" }, { status: 400 });
  if (nrp === admin && !is_admin) {
    return NextResponse.json(
      { error: "Tidak bisa mencabut hak admin diri sendiri" },
      { status: 400 }
    );
  }

  const supabase = supabaseAdmin();
  // Jangan sampai tidak ada admin tersisa
  if (!is_admin) {
    const { count } = await supabase
      .from("karyawan")
      .select("nrp", { count: "exact", head: true })
      .eq("is_admin", true);
    const { data: target } = await supabase
      .from("karyawan")
      .select("is_admin")
      .eq("nrp", nrp)
      .single();
    if (target?.is_admin && (count ?? 0) <= 1) {
      return NextResponse.json(
        { error: "Minimal harus ada 1 admin tersisa" },
        { status: 400 }
      );
    }
  }

  const { error } = await supabase
    .from("karyawan")
    .update({ is_admin })
    .eq("nrp", nrp);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
