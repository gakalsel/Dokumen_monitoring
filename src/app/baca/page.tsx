"use client";

import { useEffect, useRef, useState } from "react";
import AppNavbar from "@/components/AppNavbar";
import DokumenDetailModal from "@/components/DokumenDetailModal";
import {
  IconCheckCircle,
  IconClock,
  IconEye,
  IconFileText,
  IconSearch,
  IconX,
} from "@/components/Icons";
import Toast, { type ToastState } from "@/components/Toast";
import LoadingSpinner from "@/components/LoadingSpinner";
import type { DocumentRow } from "@/types/db";

type Row = DocumentRow & { read_at: string | null };

export default function BacaPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"semua" | "belum" | "sudah">("semua");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalDocs, setTotalDocs] = useState(0);
  const [sudahCount, setSudahCount] = useState(0);
  const [belumCount, setBelumCount] = useState(0);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  function showToast(type: "success" | "error", message: string) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  async function load(p = page, search = q, status = filter, signal?: AbortSignal) {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/baca?q=${encodeURIComponent(search.trim())}&status=${status}&page=${p}&limit=20`,
        { signal }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat");
      if (signal?.aborted) return;
      setRows(json.dokumen ?? []);
      setPage(json.page ?? p);
      setTotalPages(json.totalPages ?? 1);
      setTotalDocs(json.totalDocs ?? 0);
      setSudahCount(json.sudahCount ?? 0);
      setBelumCount(json.belumCount ?? 0);
      setFirstLoadDone(true);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      showToast("error", (e as Error).message || "Gagal memuat daftar dokumen");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  function gotoPage(p: number) {
    const safe = Math.min(Math.max(1, p), totalPages);
    setPage(safe);
    load(safe);
  }

  function switchFilter(status: "semua" | "belum" | "sudah") {
    setFilter(status);
    setPage(1);
    load(1, q, status);
  }

  // Muat awal + debounce pencarian dalam satu effect (cegah double-fetch)
  const isFirstQ = useRef(true);
  useEffect(() => {
    if (isFirstQ.current) {
      isFirstQ.current = false;
      const ctl = new AbortController();
      load(1, "", "semua", ctl.signal);
      return () => ctl.abort();
    }
    const t = setTimeout(() => {
      setPage(1);
      load(1, q, filter);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function tandaiBaca(id: string) {
    // Dipanggil dari modal Detail — user sudah membaca isi baru menandai.
    try {
      const res = await fetch(`/api/dokumen/${id}/baca`, { method: "POST" });
      if (!res.ok) {
        showToast("error", "Gagal menandai dokumen sudah dibaca");
        return;
      }
      const now = new Date().toISOString();
      // Update optimistis — hanya jika baris ini memang belum dibaca
      // (cegah counter drift saat klik ganda / race dengan reload)
      let shouldBump = false;
      setRows((prev) =>
        prev.map((r) => {
          if (r.id === id && !r.read_at) {
            shouldBump = true;
            return { ...r, read_at: now };
          }
          return r;
        })
      );
      if (shouldBump) {
        setSudahCount((c) => c + 1);
        setBelumCount((c) => Math.max(0, c - 1));
      }
      // Kalau lagi di tab "belum", barisnya tidak cocok lagi → muat ulang
      if (filter === "belum") load(page, q, filter);
      setSelected((s) => (s && s.id === id ? { ...s, read_at: now } : s));
      showToast("success", "Dokumen berhasil ditandai sudah dibaca");
    } catch {
      showToast("error", "Terjadi kesalahan jaringan");
    }
  }

  const totalCount = totalDocs;
  const progressPct = totalCount > 0 ? Math.round((sudahCount / totalCount) * 100) : 0;

  const filtered = rows;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar />

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        {/* Page Header */}
        <div className="mb-5 sm:mb-6">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Baca Dokumen
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Tinjau dan konfirmasi pembacaan dokumen internal perusahaan Anda.
          </p>
        </div>

        {/* Summary KPI Cards */}
        <div className="mb-5 sm:mb-6 grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Total
              </span>
              <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <IconFileText className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-bold text-slate-900">
              {loading ? "—" : totalCount}
            </p>
            <p className="mt-1 hidden sm:block text-xs text-slate-500">
              Dokumen tersedia untuk dibaca
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Sudah
              </span>
              <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <IconCheckCircle className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-1 sm:mt-2 flex items-baseline gap-1.5 sm:gap-2">
              <p className="text-lg sm:text-2xl font-bold text-slate-900">
                {loading ? "—" : sudahCount}
              </p>
              {!loading && (
                <span className="text-[11px] sm:text-xs font-semibold text-emerald-600">
                  ({progressPct}%)
                </span>
              )}
            </div>
            <div className="mt-2 sm:mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div
            className={`rounded-2xl border p-3 sm:p-5 shadow-2xs transition-colors ${
              !loading && belumCount > 0
                ? "border-amber-200/80 bg-amber-50/40"
                : "border-slate-200/80 bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Belum
              </span>
              <div
                className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-lg ${
                  !loading && belumCount > 0
                    ? "bg-amber-100 text-amber-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <IconClock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-bold text-slate-900">
              {loading ? "—" : belumCount}
            </p>
            <p className="mt-1 hidden sm:block text-xs text-slate-500">
              {!loading && belumCount === 0
                ? "Semua dokumen sudah Anda baca"
                : "Menunggu konfirmasi baca Anda"}
            </p>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari judul, nomor dokumen, atau kategori..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs outline-none transition-all focus:border-red-500 focus:ring-4 focus:ring-red-500/10"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <IconX className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            {(
              [
                { key: "semua", label: "Semua", shortLabel: "Semua", count: totalCount },
                { key: "belum", label: "Belum Dibaca", shortLabel: "Belum", count: belumCount },
                { key: "sudah", label: "Sudah Dibaca", shortLabel: "Sudah", count: sudahCount },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => switchFilter(tab.key)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-red-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Document List */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {loading && !firstLoadDone ? (
            <div className="divide-y divide-slate-100">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4 p-5 animate-pulse">
                  <div className="flex items-center gap-4 flex-1">
                    <div className="h-6 w-20 rounded-full bg-slate-200" />
                    <div className="space-y-2 flex-1 max-w-md">
                      <div className="h-4 w-3/4 rounded bg-slate-200" />
                      <div className="h-3 w-1/2 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="h-8 w-24 rounded-lg bg-slate-200" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <IconFileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                Tidak ada dokumen ditemukan
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {q
                  ? `Tidak ada hasil untuk "${q}". Coba kata kunci lain.`
                  : "Belum ada dokumen yang sesuai dengan filter ini."}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-slate-100">
                {filtered.map((d) => {
                  const isUnread = !d.read_at;
                  return (
                    <div
                      key={d.id}
                      onClick={() => setSelected(d)}
                      className={`p-4 transition-colors active:bg-slate-50 cursor-pointer ${
                        isUnread ? "bg-amber-50/30" : "bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              isUnread
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {isUnread ? (
                              <IconClock className="h-3 w-3" />
                            ) : (
                              <IconCheckCircle className="h-3 w-3" />
                            )}
                            <span>{isUnread ? "Belum dibaca" : "Sudah dibaca"}</span>
                          </span>
                          {d.wajib_baca && (
                            <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
                              Wajib
                            </span>
                          )}
                        </div>
                        {d.kategori && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {d.kategori}
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {d.judul}
                      </h3>

                      {(d.nomor_dokumen || d.file_name) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          {d.nomor_dokumen && (
                            <span className="font-mono text-slate-600">
                              {d.nomor_dokumen}
                            </span>
                          )}
                          {d.nomor_dokumen && d.file_name && <span>•</span>}
                          {d.file_name && (
                            <span className="text-slate-400 truncate max-w-[240px]">
                              {d.file_name}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-3 pt-3 border-t border-slate-100 flex justify-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(d);
                          }}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                            isUnread
                              ? "bg-red-600 text-white hover:bg-red-700"
                              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <IconEye className="h-3.5 w-3.5" />
                          <span>{isUnread ? "Baca Dokumen" : "Lihat Detail"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet List View */}
              <div className="hidden md:block divide-y divide-slate-100">
                {filtered.map((d) => {
                  const isUnread = !d.read_at;
                  return (
                    <div
                      key={d.id}
                      className={`group flex items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-slate-50/80 ${
                        isUnread ? "bg-amber-50/25" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            isUnread
                              ? "bg-amber-100 text-amber-700"
                              : "bg-emerald-50 text-emerald-600"
                          }`}
                        >
                          {isUnread ? (
                            <IconClock className="h-4 w-4" />
                          ) : (
                            <IconCheckCircle className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => setSelected(d)}
                              className="text-left text-sm font-semibold text-slate-900 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              {d.judul}
                            </button>
                            {d.wajib_baca && (
                              <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
                                Wajib
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                isUnread
                                  ? "bg-amber-100/80 text-amber-800"
                                  : "bg-emerald-100/80 text-emerald-700"
                              }`}
                            >
                              {isUnread ? "Belum dibaca" : "Sudah dibaca"}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                            {d.nomor_dokumen && (
                              <span className="font-mono text-slate-600">
                                {d.nomor_dokumen}
                              </span>
                            )}
                            {d.nomor_dokumen && d.kategori && <span>•</span>}
                            {d.kategori && <span>{d.kategori}</span>}
                            {d.file_name && (
                              <>
                                {(d.nomor_dokumen || d.kategori) && <span>•</span>}
                                <span className="text-slate-400 truncate max-w-[200px]">
                                  {d.file_name}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 ml-4">
                        <button
                          onClick={() => setSelected(d)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-red-200 hover:bg-red-50/40 hover:text-red-600 cursor-pointer"
                        >
                          <IconEye className="h-3.5 w-3.5" />
                          <span>Detail</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {/* Overlay spinner tengah saat ganti halaman/cari/filter */}
          {loading && firstLoadDone && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
              <LoadingSpinner size={44} label="Memuat dokumen..." />
            </div>
          )}
        </div>

        {/* Pagination */}
        {firstLoadDone && totalPages > 1 && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 sm:px-6 shadow-2xs">
            <p className="text-center sm:text-left text-xs text-slate-500">
              Halaman {page} dari {totalPages} • {totalDocs} dokumen
            </p>
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                onClick={() => gotoPage(page - 1)}
                disabled={page <= 1 || loading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                ← Sebelumnya
              </button>
              <button
                onClick={() => gotoPage(page + 1)}
                disabled={page >= totalPages || loading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Berikutnya →
              </button>
            </div>
          </div>
        )}
      </main>

      {selected && (
        <DokumenDetailModal
          key={selected.id}
          dokumen={selected}
          readAt={selected.read_at}
          onClose={() => setSelected(null)}
          onTandaiBaca={tandaiBaca}
        />
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
