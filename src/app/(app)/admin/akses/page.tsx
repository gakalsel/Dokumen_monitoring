"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import LoadingSpinner from "@/components/LoadingSpinner";
import Toast, { type ToastState } from "@/components/Toast";
import { confirmSwal, successSwal } from "@/lib/swal";
import { IconAlertCircle, IconSearch, IconShieldCheck, IconUploadCloud, IconUsers, IconX } from "@/components/Icons";
import type { Karyawan } from "@/types/db";

export default function KelolaAksesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Karyawan[]>([]);
  const [loading, setLoading] = useState(true);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [savingNrp, setSavingNrp] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  function showToast(type: "success" | "error", message: string) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  async function load(p = page, search = q, signal?: AbortSignal) {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/karyawan?q=${encodeURIComponent(search.trim())}&page=${p}&limit=20`,
        { signal }
      );
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          router.replace("/baca");
          return;
        }
        throw new Error(json.error || "Gagal memuat data karyawan");
      }
      if (signal?.aborted) return;
      setRows(json.rows ?? []);
      setPage(json.page ?? p);
      setTotalPages(json.totalPages ?? 1);
      setTotal(json.total ?? 0);
      setFirstLoadDone(true);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      showToast("error", (e as Error).message || "Gagal memuat data karyawan");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  function gotoPage(p: number) {
    const safe = Math.min(Math.max(1, p), totalPages);
    setPage(safe);
    load(safe);
  }

  // Muat awal + debounce pencarian dalam satu effect (cegah double-fetch)
  const isFirstQ = useRef(true);
  useEffect(() => {
    if (isFirstQ.current) {
      isFirstQ.current = false;
      const ctl = new AbortController();
      load(1, "", ctl.signal);
      return () => ctl.abort();
    }
    const t = setTimeout(() => {
      setPage(1);
      load(1, q);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function toggleAdmin(k: Karyawan) {
    const next = !k.is_admin;
    const ok = await confirmSwal({
      title: next ? "Jadikan admin?" : "Cabut hak admin?",
      text: next
        ? `${k.nm_karyawan || k.nrp} (${k.nrp}) akan bisa tambah/hapus dokumen dan melihat daftar pembaca.`
        : `Hak admin ${k.nm_karyawan || k.nrp} (${k.nrp}) akan dicabut.`,
      confirmText: next ? "Ya, jadikan admin" : "Ya, cabut",
    });
    if (!ok) return;
    setSavingNrp(k.nrp);
    try {
      const res = await fetch("/api/admin/karyawan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nrp: k.nrp, is_admin: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      setRows((prev) => prev.map((r) => (r.nrp === k.nrp ? { ...r, is_admin: next } : r)));
      await successSwal(
        "Berhasil",
        next ? `${k.nrp} sekarang admin.` : `Hak admin ${k.nrp} dicabut.`
      );
    } catch (e) {
      showToast("error", (e as Error).message || "Gagal menyimpan");
    } finally {
      setSavingNrp(null);
    }
  }

  const adminCount = rows.filter((r) => r.is_admin).length;

  // Import CSV karyawan
  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [importResult, setImportResult] = useState<{
    totalBaris: number;
    imported: number;
    skipped: number;
    gagal: number;
    errors: string[];
  } | null>(null);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setImportError("");
    setImportResult(null);
    if (!importFile) {
      setImportError("Pilih file CSV terlebih dahulu.");
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      const res = await fetch("/api/admin/karyawan/import", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Import gagal");
      setImportResult(json);
      setImportFile(null);
      setShowImport(false);
      await successSwal(
        "Import selesai",
        `${json.imported} data masuk, ${json.skipped} dilewati.`
      );
      setPage(1);
      load(1, q);
    } catch (err) {
      setImportError((err as Error).message || "Import gagal");
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-5 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Kelola Akses
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Atur siapa saja yang menjadi admin. Admin bisa tambah/hapus dokumen
              dan melihat daftar pembaca. Karyawan biasa hanya bisa membaca.
            </p>
          </div>
          <button
            onClick={() => {
              setImportFile(null);
              setImportError("");
              setImportResult(null);
              setShowImport(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-blue-800 active:scale-[0.99] cursor-pointer shrink-0"
          >
            <IconUploadCloud className="h-4 w-4" />
            <span>Import CSV</span>
          </button>
        </div>

        {/* Search */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama / NRP / dept..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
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
          <span className="text-xs font-medium text-slate-500 hidden sm:inline">
            {total} karyawan{adminCount > 0 ? ` • ${adminCount} admin di halaman ini` : ""}
          </span>
        </div>

        {/* Table */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {loading && !firstLoadDone ? (
            <div className="divide-y divide-slate-100">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4 p-5 animate-pulse">
                  <div className="space-y-2 flex-1 max-w-sm">
                    <div className="h-4 w-3/4 rounded bg-slate-200" />
                    <div className="h-3 w-1/3 rounded bg-slate-100" />
                  </div>
                  <div className="h-8 w-20 rounded-full bg-slate-200" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <IconUsers className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {q ? "Karyawan tidak ditemukan" : "Belum ada data karyawan"}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-blue-700 text-xs font-semibold text-white">
                  <tr>
                    <th className="px-6 py-3.5">Karyawan</th>
                    <th className="px-4 py-3.5 hidden md:table-cell">Dept / Jabatan</th>
                    <th className="px-6 py-3.5 text-right">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((k) => {
                    const saving = savingNrp === k.nrp;
                    return (
                      <tr key={k.nrp} className="transition-colors hover:bg-slate-50/80">
                        <td className="px-6 py-4">
                          <p className="text-sm font-semibold text-slate-900 truncate max-w-[220px]">
                            {k.nm_karyawan || "Tanpa Nama"}
                          </p>
                          <p className="text-xs text-slate-500">NRP {k.nrp}</p>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-500 hidden md:table-cell">
                          {[k.nm_dept, k.jabatan_karyawan].filter(Boolean).join(" • ") || "-"}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => toggleAdmin(k)}
                            disabled={saving}
                            role="switch"
                            aria-checked={k.is_admin}
                            aria-label={`Jadikan ${k.nrp} ${k.is_admin ? "bukan admin" : "admin"}`}
                            title={k.is_admin ? "Klik untuk cabut admin" : "Klik untuk jadikan admin"}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer ${
                              k.is_admin
                                ? "bg-blue-600 text-white shadow-sm hover:bg-blue-700"
                                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                            }`}
                          >
                            <IconShieldCheck className="h-3.5 w-3.5" />
                            <span>{saving ? "..." : k.is_admin ? "Admin" : "User"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {loading && firstLoadDone && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
              <LoadingSpinner size={44} label="Memuat karyawan..." />
            </div>
          )}
          {firstLoadDone && totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-6 py-3">
              <p className="text-xs text-slate-500">
                Halaman {page} dari {totalPages} • {total} karyawan
              </p>
              <div className="flex items-center gap-2">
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
        </div>
      </main>

      {/* Modal Import CSV */}
      {showImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fade-in"
          onClick={() => !importing && setShowImport(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Import Karyawan (CSV)
                </h2>
                <p className="text-xs text-slate-500">
                  Format sama seperti file inject: kolom <span className="font-mono">nrp</span> wajib, NRP ganda & baris kosong dilewati otomatis.
                </p>
              </div>
              <button
                onClick={() => !importing && setShowImport(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleImport} className="p-6 space-y-4">
              <label htmlFor="csv-file" className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/30">
                <IconUploadCloud className="h-7 w-7 text-blue-600 mb-1.5" />
                {importFile ? (
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-800">{importFile.name}</p>
                    <p className="text-xs text-slate-500">
                      {(importFile.size / 1024).toFixed(1)} KB • Klik untuk ganti file
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-700">Pilih file CSV</p>
                    <p className="text-xs text-slate-400">Maksimal 5MB • kolom nrp, nm_karyawan, nm_dept, ...</p>
                  </div>
                )}
                <input
                  id="csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={importing}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f && f.size > 5 * 1024 * 1024) {
                      setImportError("Ukuran CSV maksimal 5MB.");
                      e.target.value = "";
                      return;
                    }
                    setImportError("");
                    setImportResult(null);
                    setImportFile(f);
                  }}
                  className="hidden"
                />
              </label>

              {importError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  <IconAlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                  <span>{importError}</span>
                </div>
              )}

              {importResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 space-y-1">
                  <p className="font-semibold">Import selesai.</p>
                  <p>Total baris: {importResult.totalBaris} • Masuk: {importResult.imported} • Dilewati: {importResult.skipped} • Gagal: {importResult.gagal}</p>
                  {importResult.errors.length > 0 && (
                    <ul className="list-disc pl-4">
                      {importResult.errors.map((er, i) => (
                        <li key={i}>{er}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  disabled={importing}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  {importResult ? "Tutup" : "Batal"}
                </button>
                <button
                  type="submit"
                  disabled={importing || !importFile}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  {importing ? (
                    <>
                      <LoadingSpinner size={16} className="text-white" />
                      <span>Mengimpor...</span>
                    </>
                  ) : (
                    <span>Proses Import</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
