"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { DocumentRow } from "@/types/db";
import {
  IconCheckCircle,
  IconExternalLink,
  IconFileText,
  IconSpinner,
  IconX,
} from "./Icons";
import LoadingSpinner from "./LoadingSpinner";

type Props = {
  dokumen: DocumentRow;
  readAt: string | null;
  onTandaiBaca: (id: string, opts?: { silent?: boolean }) => Promise<void> | void;
  onClose: () => void;
};

export default function DokumenDetailModal({
  dokumen,
  readAt,
  onTandaiBaca,
  onClose,
}: Props) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [directUrl, setDirectUrl] = useState<string | null>(null);
  const [isImageFile, setIsImageFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(Boolean(dokumen.file_url || dokumen.drive_file_id));
  const [marking, setMarking] = useState(false);
  // Status bingkai PDF: iframe memberi tahu lewat onLoad/onError,
  // jadi user selalu tahu apakah pratinjau sedang dimuat atau gagal.
  const [frameState, setFrameState] = useState<"loading" | "ready" | "error">("loading");
  const [frameKey, setFrameKey] = useState(0);
  // Fallback: kalau <img> thumbnail gagal dimuat, tampilkan via
  // pratinjau Drive (iframe) agar tidak mentok ikon rusak.
  const [imgGagal, setImgGagal] = useState(false);

  // Dipakai untuk pesan "koneksi lambat" kalau loading lebih dari 6 detik.
  const [slowLoad, setSlowLoad] = useState(false);
  // Naikkan untuk memicu muat ulang manual via tombol "Coba lagi".
  const [retryKey, setRetryKey] = useState(0);
  // Pernyataan sudah membaca — wajib dicentang sebelum tombol aktif.
  // Di-reset per dokumen via key={dokumen.id} di pemanggil (remount),
  // jadi tidak perlu effect reset di sini.
  const [ack, setAck] = useState(false);

  // Kuis pemahaman: diambil sekali saat modal dibuka.
  type KuisSoal = { id: string; pertanyaan: string; opsi: { key: number; teks: string }[] };
  type KuisInfo = {
    quizWajib: boolean;
    passingScore: number;
    sudahMengerjakan: boolean;
    hasil: { benar: number; total: number; skor: number; lulus: boolean } | null;
    totalSoal: number;
    soal: KuisSoal[];
  };
  const [kuis, setKuis] = useState<KuisInfo | null>(null);
  const [kuisPhase, setKuisPhase] = useState<"idle" | "playing" | "result">("idle");
  const [qIdx, setQIdx] = useState(0);
  const [jawaban, setJawaban] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [kuisError, setKuisError] = useState<string | null>(null);
  const [hasil, setHasil] = useState<KuisInfo["hasil"]>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!dokumen.file_url && !dokumen.drive_file_id) return;
    let active = true;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let slowTimer: ReturnType<typeof setTimeout> | null = null;

    // Coba ulang diam-diam hingga 10x (total ±25 detik). Selama itu user
    // hanya melihat animasi loading — tidak ada error yang mengagetkan.
    const MAX_ATTEMPT = 10;
    slowTimer = setTimeout(() => {
      if (active) setSlowLoad(true);
    }, 6000);
    const load = async (attempt: number): Promise<void> => {
      try {
        const r = await fetch(`/api/dokumen/${dokumen.id}/file`, { signal: ctl.signal });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Server merespons ${r.status}`);
        if (!active) return;
        setFileUrl(j.url ?? null);
        if (!j.url) throw new Error("Server tidak mengembalikan URL file");
        setDirectUrl(j.directUrl ?? null);
        setIsImageFile(Boolean(j.isImage));
        setFrameState("loading");
        setLoadingFile(false);
      } catch (e) {
        if (!active || (e as Error).name === "AbortError") return;
        if (attempt < MAX_ATTEMPT) {
          timer = setTimeout(() => {
            if (active) void load(attempt + 1);
          }, Math.min(800 * attempt, 3000));
          return;
        }
        setFileUrl(null);
        setFileError((e as Error).message || "Gagal memuat file lampiran.");
        setLoadingFile(false);
      }
    };
    void load(1);

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (slowTimer) clearTimeout(slowTimer);
      ctl.abort();
    };
  }, [dokumen.id, dokumen.file_url, dokumen.drive_file_id, retryKey]);

  // Pengaman: kalau bingkai PDF tidak pernah memberi kabar selesai/gagal
  // dalam 25 detik (mis. viewer macet), anggap gagal agar user tidak
  // menatap spinner selamanya. Jeda wajib baca tetap dimulai supaya user
  // tidak terkunci selamanya (bisa baca via tab baru/unduhan).
  useEffect(() => {
    if (!fileUrl || frameState !== "loading") return;
    const t = setTimeout(() => {
      setFrameState((s) => (s === "loading" ? "error" : s));
    }, 25000);
    return () => clearTimeout(t);
  }, [fileUrl, frameState]);

  const isPdf = (dokumen.file_name ?? "").toLowerCase().endsWith(".pdf");

  // Dokumen berkuis = alur khusus: TIDAK ada tandai manual.
  // Tombol berubah jadi "Kerjakan Kuis"; submit kuis otomatis menandai dibaca.
  const hasQuiz = Boolean(dokumen.quiz_wajib) || Boolean(kuis?.quizWajib);
  const kuisRef = useRef<HTMLDivElement | null>(null);

  function startKuis() {
    setJawaban({});
    setQIdx(0);
    setKuisError(null);
    setKuisPhase("playing");
    requestAnimationFrame(() => {
      kuisRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function handleMark() {
    setMarking(true);
    try {
      await onTandaiBaca(dokumen.id);
    } finally {
      setMarking(false);
    }
  }

  useEffect(() => {
    let active = true;
    const ctl = new AbortController();
    fetch(`/api/dokumen/${dokumen.id}/kuis`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!active || !j) return;
        setKuis(j as KuisInfo);
        if (j.sudahMengerjakan) setHasil(j.hasil ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
      ctl.abort();
    };
  }, [dokumen.id]);

  async function kumpulkanKuis() {
    if (!kuis || submitting) return;
    setSubmitting(true);
    setKuisError(null);
    try {
      const res = await fetch(`/api/dokumen/${dokumen.id}/kuis/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jawaban }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal mengumpulkan jawaban");
      setHasil(json.hasil);
      setKuisPhase("result");
      setKuis((prev) => (prev ? { ...prev, sudahMengerjakan: true, hasil: json.hasil } : prev));
      // Kuis selesai = otomatis tercatat sudah dibaca (tanpa swal ganda).
      await onTandaiBaca(dokumen.id, { silent: true });
    } catch (e) {
      setKuisError((e as Error).message || "Gagal mengumpulkan jawaban");
    } finally {
      setSubmitting(false);
    }
  }

  const formattedReadAt = readAt
    ? new Date(readAt).toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  // Nilai kuis turunan (tanpa IIFE bersarang di JSX).
  const quizSoalList = kuis?.soal ?? [];
  const quizCur = quizSoalList[qIdx] ?? null;
  const quizAnswered = Object.keys(jawaban).length;
  const quizIsLast = qIdx >= quizSoalList.length - 1;
  const quizHasil = hasil ?? kuis?.hasil ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-doc-title"
    >
      <div
        className="flex max-h-[92vh] sm:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 sm:gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <IconFileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="modal-doc-title"
                  className="text-lg font-semibold text-slate-900 leading-snug"
                >
                  {dokumen.judul}
                </h2>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {dokumen.nomor_dokumen && (
                  <span className="font-mono rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                    {dokumen.nomor_dokumen}
                  </span>
                )}
                {dokumen.kategori && (
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
                    {dokumen.kategori}
                  </span>
                )}
                {dokumen.created_at && (
                  <span>
                    Diunggah{" "}
                    {new Date(dokumen.created_at).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Tutup modal"
          >
            <IconX className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {dokumen.deskripsi && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Ringkasan / Deskripsi
              </p>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {dokumen.deskripsi}
              </p>
            </div>
          )}

          <div>
            {(dokumen.file_url || dokumen.drive_file_id) ? (
              loadingFile ? (
                <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500">
                  <LoadingSpinner size={44} />
                  <p className="text-sm font-medium">
                    {slowLoad ? "Koneksi lambat, masih mencoba memuat..." : "Menyiapkan pratinjau dokumen..."}
                  </p>
                </div>
              ) : fileUrl ? (
                isImageFile && directUrl ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
                      <span className="text-xs font-medium text-slate-600 truncate">
                        {dokumen.file_name || "Foto Dokumen"}
                      </span>
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        <span>Buka di Tab Baru</span>
                        <IconExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                    {!imgGagal ? (
                      <Image
                        src={directUrl}
                        alt={dokumen.file_name || "Foto dokumen"}
                        width={1600}
                        height={900}
                        unoptimized
                        className="max-h-[52vh] w-full object-contain bg-white"
                        onError={() => setImgGagal(true)}
                      />
                    ) : (
                      <iframe
                        src={fileUrl}
                        title={dokumen.file_name || "Pratinjau file"}
                        className="h-[50vh] w-full bg-white"
                      />
                    )}
                  </div>
                ) : isPdf ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
                      <span className="text-xs font-medium text-slate-600 truncate">
                        {dokumen.file_name || "Dokumen PDF"}
                      </span>
                      <div className="flex items-center gap-3">
                        <a
                          href={fileUrl}
                          download={dokumen.file_name || true}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <span>Unduh</span>
                          <IconExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <span>Buka di Tab Baru</span>
                          <IconExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                    {/* iframe (bukan embed): bisa scroll, ada event muat/gagal,
                        dan berfungsi di mobile sehingga fallback khusus HP dihapus. */}
                    <div className="relative h-[60vh] w-full bg-white" style={{ touchAction: "pan-y" }}>
                      {frameState === "loading" && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white">
                          <LoadingSpinner size={44} />
                          <p className="text-sm font-medium text-slate-500">
                            Memuat pratinjau PDF...
                          </p>
                        </div>
                      )}
                      {frameState === "error" ? (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white px-6 text-center">
                          <p className="text-sm font-medium text-slate-800">
                            Pratinjau tidak bisa dimuat di sini.
                          </p>
                          <p className="text-xs text-slate-500">
                            Buka di tab baru atau unduh untuk membaca dokumen.
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <button
                              onClick={() => {
                                setFrameState("loading");
                                setFrameKey((k) => k + 1);
                              }}
                              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Coba lagi
                            </button>
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              Buka di Tab Baru
                            </a>
                          </div>
                        </div>
                      ) : (
                        <iframe
                          key={frameKey}
                          src={fileUrl}
                          title={dokumen.file_name || "Pratinjau PDF"}
                          className="absolute inset-0 h-full w-full"
                          onLoad={() => setFrameState("ready")}
                          onError={() => setFrameState("error")}
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-blue-600">
                        <IconFileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {dokumen.file_name || "Lampiran Dokumen"}
                        </p>
                        <p className="text-xs text-slate-500">
                          Klik tombol di sebelah kanan untuk membuka atau mengunduh file
                        </p>
                      </div>
                    </div>
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                    >
                      <span>Buka / Unduh</span>
                      <IconExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )
              ) : (
                <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-red-200 bg-red-50/50 px-4 text-center text-red-600">
                  <p className="text-sm font-medium">Gagal memuat file lampiran.</p>
                  {fileError && <p className="text-xs">{fileError}</p>}
                  <button
                    onClick={() => {
                      setFileError(null);
                      setFileUrl(null);
                      setDirectUrl(null);
                      setImgGagal(false);
                      setSlowLoad(false);
                      setLoadingFile(true);
                      setRetryKey((k) => k + 1);
                    }}
                    className="mt-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                  >
                    Coba lagi
                  </button>
                </div>
              )
            ) : (
              <div className="flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-slate-500">
                <IconFileText className="h-6 w-6 text-slate-400 mb-1.5" />
                <p className="text-sm">Dokumen ini tidak memiliki file lampiran.</p>
              </div>
            )}

            {/* Panel aksi mobile: di dalam alur scroll (hanya tampil < sm).
                User harus scroll melewati pratinjau dulu untuk mencapai
                checkbox + tombol. Di desktop (sm+) panel ini disembunyikan
                karena footer sticky selalu terlihat. */}
            {!readAt && !hasQuiz && (
              <div className="sm:hidden rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <label
                  htmlFor={`ack-${dokumen.id}-m`}
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 has-checked:border-blue-500 has-checked:bg-blue-50/60"
                >
                  <input
                    id={`ack-${dokumen.id}-m`}
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                  />
                  <span className="text-xs leading-relaxed text-slate-700">
                    Saya menyatakan sudah membaca dan memahami dokumen ini sampai selesai.
                  </span>
                </label>
                <button
                  onClick={handleMark}
                  disabled={marking || !ack}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {marking ? (
                    <>
                      <IconSpinner className="h-4 w-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <IconCheckCircle className="h-4 w-4" />
                      <span>Tandai Sudah Dibaca</span>
                    </>
                  )}
                </button>
              </div>
            )}
            {!readAt && hasQuiz && (
              <button
                type="button"
                onClick={startKuis}
                className="sm:hidden inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 transition-all cursor-pointer"
              >
                <IconFileText className="h-4 w-4" />
                <span>Kerjakan Kuis untuk Tandai Selesai</span>
              </button>
            )}

            {/* Kuis pemahaman */}
            {hasQuiz && (
              <div ref={kuisRef} className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 sm:p-5 space-y-3 scroll-mt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Kuis Pemahaman
                  </h3>
                  <span className="text-xs text-slate-500">
                    Lulus ≥ {kuis?.passingScore ?? dokumen.passing_score ?? 70}
                  </span>
                </div>
                {!kuis ? (
                  <div className="flex items-center justify-center py-6">
                    <LoadingSpinner size={32} label="Memuat kuis..." />
                  </div>
                ) : kuis.sudahMengerjakan ? (
                  quizHasil ? (
                    <div className="flex items-center gap-4 rounded-xl bg-white p-4 border border-slate-200">
                      <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-bold ${quizHasil.lulus ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {quizHasil.skor}
                      </div>
                      <div>
                        <p className={`text-sm font-bold ${quizHasil.lulus ? "text-emerald-700" : "text-amber-700"}`}>
                          {quizHasil.lulus ? "Lulus — Anda memahami dokumen ini." : "Belum lulus — pelajari lagi dokumennya."}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Benar {quizHasil.benar} dari {quizHasil.total} soal • 1x kesempatan sudah dipakai
                        </p>
                      </div>
                    </div>
                  ) : null
                ) : kuisPhase === "idle" ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-4">
                    <p className="text-xs text-slate-600">
                      {kuis.totalSoal} soal pilihan ganda • <span className="font-semibold">hanya 1x kesempatan</span> • nilai langsung keluar setelah kumpulkan. Gunakan tombol <span className="font-semibold">Kerjakan Kuis</span> di bawah untuk mulai.
                    </p>
                  </div>
                ) : quizCur ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold">Soal {qIdx + 1} dari {quizSoalList.length}</span>
                      <span>{quizAnswered}/{quizSoalList.length} terjawab</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(quizAnswered / Math.max(1, quizSoalList.length)) * 100}%` }} />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{quizCur.pertanyaan}</p>
                    <div className="space-y-2">
                      {quizCur.opsi.map((op) => {
                        const picked = jawaban[quizCur.id] === op.key;
                        return (
                          <button
                            key={op.key}
                            type="button"
                            onClick={() => setJawaban((p) => ({ ...p, [quizCur.id]: op.key }))}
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
                      {quizIsLast ? (
                        <button
                          type="button"
                          onClick={kumpulkanKuis}
                          disabled={quizAnswered < quizSoalList.length || submitting}
                          title={quizAnswered < quizSoalList.length ? "Jawab semua soal dulu" : undefined}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <IconSpinner className="h-3.5 w-3.5 animate-spin" />
                              <span>Menilai...</span>
                            </>
                          ) : (
                            <span>Kumpulkan Jawaban ({quizAnswered}/{quizSoalList.length})</span>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setQIdx((i) => Math.min(quizSoalList.length - 1, i + 1))}
                          disabled={jawaban[quizCur.id] === undefined}
                          title={jawaban[quizCur.id] === undefined ? "Pilih jawaban dulu" : undefined}
                          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          Lanjut →
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer — desktop: selalu terlihat. Mobile: disembunyikan,
            gantinya panel di dalam alur scroll (di bawah) agar user harus
            scroll melewati dokumen dulu untuk mencapai tombol. */}
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
          <div>
            {readAt ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <IconCheckCircle className="h-4 w-4 text-emerald-600" />
                <span>Sudah dibaca{formattedReadAt ? ` • ${formattedReadAt}` : ""}</span>
              </span>
            ) : hasQuiz ? (
              <p className="text-xs text-slate-500 max-w-xs">
                Dokumen ini wajib kuis — kerjakan kuis di atas untuk menandai selesai.
              </p>
            ) : (
              <label
                htmlFor={`ack-${dokumen.id}-d`}
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 has-checked:border-blue-500 has-checked:bg-blue-50/60"
              >
                <input
                  id={`ack-${dokumen.id}-d`}
                  type="checkbox"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                />
                <span className="text-xs leading-relaxed text-slate-700">
                  Saya menyatakan sudah membaca dan memahami dokumen{" "}
                  <span className="font-semibold text-slate-900">
                    &ldquo;{dokumen.judul}&rdquo;
                  </span>{" "}
                  ini.
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Tutup
            </button>
            {!readAt && !hasQuiz && (
              <button
                onClick={handleMark}
                disabled={marking || !ack}
                title={!ack ? "Centang pernyataan sudah membaca terlebih dahulu" : undefined}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {marking ? (
                  <>
                    <IconSpinner className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <IconCheckCircle className="h-4 w-4" />
                    <span>Tandai Sudah Dibaca</span>
                  </>
                )}
              </button>
            )}
            {!readAt && hasQuiz && (
              <button
                onClick={startKuis}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 transition-all cursor-pointer"
              >
                <IconFileText className="h-4 w-4" />
                <span>Kerjakan Kuis</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
