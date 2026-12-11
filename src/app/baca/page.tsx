"use client";

import { useEffect, useMemo, useState } from "react";
import AppNavbar from "@/components/AppNavbar";
import DokumenDetailModal from "@/components/DokumenDetailModal";
import {
  IconCheckCircle,
  IconClock,
  IconEye,
  IconFileText,
  IconSearch,
  IconSpinner,
  IconX,
} from "@/components/Icons";
import Toast, { type ToastState } from "@/components/Toast";
import type { DocumentRow } from "@/types/db";

type Row = DocumentRow & { read_at: string | null };

export default function BacaPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"semua" | "belum" | "sudah">("semua");
  const [selected, setSelected] = useState<Row | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  function showToast(type: "success" | "error", message: string) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/baca")
      .then((res) => res.json())
      .then((json) => {
        if (active) setRows(json.dokumen ?? []);
      })
      .catch(() => {
        if (active) {
          setToast({ type: "error", message: "Gagal memuat daftar dokumen" });
          setTimeout(() => setToast(null), 3500);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function tandaiBaca(id: string) {
    setMarkingId(id);
    try {
      const res = await fetch(`/api/dokumen/${id}/baca`, { method: "POST" });
      if (!res.ok) {
        showToast("error", "Gagal menandai dokumen sudah dibaca");
        return;
      }
      const now = new Date().toISOString();
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, read_at: now } : r))
      );
      setSelected((s) => (s && s.id === id ? { ...s, read_at: now } : s));
      showToast("success", "Dokumen berhasil ditandai sudah dibaca");
    } catch {
      showToast("error", "Terjadi kesalahan jaringan");
    } finally {
      setMarkingId(null);
    }
  }

  const totalCount = rows.length;
  const sudahCount = useMemo(() => rows.filter((r) => r.read_at).length, [rows]);
  const belumCount = totalCount - sudahCount;
  const progressPct = totalCount > 0 ? Math.round((sudahCount / totalCount) * 100) : 0;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "belum" && r.read_at) return false;
      if (filter === "sudah" && !r.read_at) return false;
      if (
        query &&
        !`${r.judul} ${r.nomor_dokumen ?? ""} ${r.kategori ?? ""}`
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, q, filter]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Baca Dokumen
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tinjau dan konfirmasi pembacaan dokumen internal perusahaan Anda.
          </p>
        </div>

        {/* Summary KPI Cards */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Total Dokumen
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <IconFileText className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {loading ? "—" : totalCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Dokumen tersedia untuk dibaca
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Sudah Dibaca
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <IconCheckCircle className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="text-2xl font-bold text-slate-900">
                {loading ? "—" : sudahCount}
              </p>
              {!loading && (
                <span className="text-xs font-semibold text-emerald-600">
                  ({progressPct}%)
                </span>
              )}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div
            className={`rounded-2xl border p-5 shadow-2xs transition-colors ${
              !loading && belumCount > 0
                ? "border-amber-200/80 bg-amber-50/40"
                : "border-slate-200/80 bg-white"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Belum Dibaca
              </span>
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  !loading && belumCount > 0
                    ? "bg-amber-100 text-amber-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <IconClock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {loading ? "—" : belumCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {!loading && belumCount === 0
                ? "Semua dokumen sudah Anda baca"
                : "Menunggu konfirmasi baca Anda"}
            </p>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari judul, nomor dokumen, atau kategori..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs outline-none transition-all focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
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

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            {(
              [
                { key: "semua", label: "Semua", count: totalCount },
                { key: "belum", label: "Belum Dibaca", count: belumCount },
                { key: "sudah", label: "Sudah Dibaca", count: sudahCount },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setFilter(tab.key)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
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
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {loading ? (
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
          ) : filtered.length === 0 ? (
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
            <div className="divide-y divide-slate-100">
              {filtered.map((d) => {
                const isUnread = !d.read_at;
                const isMarking = markingId === d.id;
                return (
                  <div
                    key={d.id}
                    className={`group flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 transition-colors hover:bg-slate-50/80 ${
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
                            className="text-left text-sm font-semibold text-slate-900 hover:text-indigo-600 transition-colors cursor-pointer"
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

                    <div className="flex items-center gap-2 shrink-0 sm:ml-4">
                      <button
                        onClick={() => setSelected(d)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-indigo-600 cursor-pointer"
                      >
                        <IconEye className="h-3.5 w-3.5" />
                        <span>Detail</span>
                      </button>

                      {isUnread && (
                        <button
                          onClick={() => tandaiBaca(d.id)}
                          disabled={isMarking}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-all hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                        >
                          {isMarking ? (
                            <IconSpinner className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <IconCheckCircle className="h-3.5 w-3.5" />
                          )}
                          <span>{isMarking ? "Menyimpan..." : "Tandai Dibaca"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {selected && (
        <DokumenDetailModal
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
