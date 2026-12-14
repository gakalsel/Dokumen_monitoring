"use client";

import { useEffect, useState } from "react";
import LoadingSpinner from "./LoadingSpinner";

export type KuisSoal = { id: string; pertanyaan: string; opsi: { key: number; teks: string }[] };
export type KuisInfo = {
  quizWajib: boolean;
  passingScore: number;
  sudahMengerjakan: boolean;
  hasil: { benar: number; total: number; skor: number; lulus: boolean; created_at?: string } | null;
  totalSoal: number;
  soal: KuisSoal[];
};

type Props = {
  dokumenId: string;
  judul: string;
  initialKuis: KuisInfo | null;
  onSelesai: (hasil: NonNullable<KuisInfo["hasil"]>) => void;
  onClose: () => void;
};

/**
 * Popup khusus mengerjakan kuis — terpisah dari popup pratinjau dokumen.
 * Jawaban tersimpan di state modal ini, jadi tidak akan ter-reset oleh
 * tombol "Kerjakan Kuis" (membuka modal = sesi baru yang disengaja).
 * 1x kesempatan: server menolak submit kedua.
 */
export default function KuisModal({ dokumenId, judul, initialKuis, onSelesai, onClose }: Props) {
  const [kuis, setKuis] = useState<KuisInfo | null>(initialKuis);
  const [qIdx, setQIdx] = useState(0);
  const [jawaban, setJawaban] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [kuisError, setKuisError] = useState<string | null>(null);
  const [hasil, setHasil] = useState<KuisInfo["hasil"]>(initialKuis?.hasil ?? null);

  useEffect(() => {
    if (initialKuis) return;
    let active = true;
    const ctl = new AbortController();
    fetch(`/api/dokumen/${dokumenId}/kuis`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: KuisInfo | null) => {
        if (!active || !j) return;
        setKuis(j);
        if (j.sudahMengerjakan) setHasil(j.hasil ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
      ctl.abort();
    };
  }, [dokumenId, initialKuis]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function kumpulkan() {
    if (!kuis || submitting) return;
    setSubmitting(true);
    setKuisError(null);
    try {
      const res = await fetch(`/api/dokumen/${dokumenId}/kuis/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jawaban }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal mengumpulkan jawaban");
      setHasil(json.hasil);
      await onSelesai(json.hasil);
    } catch (e) {
      setKuisError((e as Error).message || "Gagal mengumpulkan jawaban");
    } finally {
      setSubmitting(false);
    }
  }

  const soalList = kuis?.soal ?? [];
  const cur = soalList[qIdx];
  const terjawab = Object.keys(jawaban).length;
  const isLast = qIdx >= soalList.length - 1;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/70 p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Kuis pemahaman"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Kuis Pemahaman
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 truncate">
              {judul} • Lulus ≥ {kuis?.passingScore ?? 70}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Tutup kuis"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {!kuis ? (
            <div className="flex h-48 items-center justify-center">
              <LoadingSpinner size={40} label="Memuat soal..." />
            </div>
          ) : hasil ? (
            <div className="flex flex-col items-center gap-4 py-4 text-center">
              <div className={`flex h-24 w-24 items-center justify-center rounded-full text-3xl font-bold ${hasil.lulus ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                {hasil.skor}
              </div>
              <div>
                <p className={`text-base font-bold ${hasil.lulus ? "text-emerald-700" : "text-amber-700"}`}>
                  {hasil.lulus ? "Lulus — Anda memahami dokumen ini." : "Belum lulus — pelajari lagi dokumennya."}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Benar {hasil.benar} dari {hasil.total} soal • 1x kesempatan sudah dipakai
                </p>
              </div>
              <button
                onClick={onClose}
                className="mt-2 w-full sm:w-auto rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-bold text-white hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Selesai
              </button>
            </div>
          ) : kuis.sudahMengerjakan ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Kuis ini sudah dikerjakan (1x kesempatan).
            </p>
          ) : !cur ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Soal tidak tersedia untuk dokumen ini.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold">Soal {qIdx + 1} dari {soalList.length}</span>
                <span>{terjawab}/{soalList.length} terjawab</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(terjawab / Math.max(1, soalList.length)) * 100}%` }} />
              </div>
              <p className="text-sm font-semibold text-slate-900">{cur.pertanyaan}</p>
              <div className="space-y-2">
                {cur.opsi.map((op) => {
                  const picked = jawaban[cur.id] === op.key;
                  return (
                    <button
                      key={op.key}
                      type="button"
                      onClick={() => setJawaban((p) => ({ ...p, [cur.id]: op.key }))}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all cursor-pointer ${
                        picked
                          ? "border-indigo-600 bg-indigo-50 font-semibold text-slate-900"
                          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                      }`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${picked ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-transparent"}`}>
                        ✓
                      </span>
                      <span>{op.teks}</span>
                    </button>
                  );
                })}
              </div>
              {kuisError && (
                <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">{kuisError}</p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQIdx((i) => Math.max(0, i - 1))}
                  disabled={qIdx === 0 || submitting}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  ← Sebelumnya
                </button>
                {isLast ? (
                  <button
                    type="button"
                    onClick={kumpulkan}
                    disabled={terjawab < soalList.length || submitting}
                    title={terjawab < soalList.length ? "Jawab semua soal dulu" : undefined}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {submitting ? "Menilai..." : `Kumpulkan Jawaban (${terjawab}/${soalList.length})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setQIdx((i) => Math.min(soalList.length - 1, i + 1))}
                    disabled={jawaban[cur.id] === undefined}
                    title={jawaban[cur.id] === undefined ? "Pilih jawaban dulu" : undefined}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Lanjut →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
