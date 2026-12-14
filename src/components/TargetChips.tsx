"use client";

type Chip = { key: string; label: string; tone: "dept" | "perusahaan" };

const TONE_CLASS: Record<Chip["tone"], string> = {
  dept: "bg-blue-50 text-blue-700 border-blue-200",
  perusahaan: "bg-violet-50 text-violet-700 border-violet-200",
};

/**
 * Daftar chip target yang dipadatkan: tampilkan maksimal `max` chip,
 * sisanya diringkas jadi "+N" (hover untuk lihat semua via title).
 * Default 3 + "+N" agar baris tabel tidak melebar.
 */
export default function TargetChips({
  depts = [],
  comps = [],
  max = 3,
}: {
  depts?: string[];
  comps?: string[];
  max?: number;
}) {
  const items: Chip[] = [
    ...depts.map((d) => ({ key: `d-${d}`, label: d, tone: "dept" as const })),
    ...comps.map((c) => ({ key: `c-${c}`, label: c, tone: "perusahaan" as const })),
  ];
  if (items.length === 0) return null;
  const shown = items.slice(0, max);
  const hidden = items.slice(max);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {shown.map((t) => (
        <span
          key={t.key}
          className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold border ${TONE_CLASS[t.tone]}`}
        >
          {t.label}
        </span>
      ))}
      {hidden.length > 0 && (
        <span
          className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 border border-slate-200 cursor-default"
          title={hidden.map((t) => t.label).join(", ")}
        >
          +{hidden.length}
        </span>
      )}
    </span>
  );
}
