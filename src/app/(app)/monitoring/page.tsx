"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconAlertCircle,
  IconBarChart,
  IconCheckCircle,
  IconClock,
  IconDownload,
  IconEye,
  IconFileText,
  IconPlus,
  IconSearch,
  IconSpinner,
  IconTrash,
  IconUploadCloud,
  IconUsers,
  IconX,
} from "@/components/Icons";
import Toast, { type ToastState } from "@/components/Toast";
import TargetChips from "@/components/TargetChips";
import { successSwal } from "@/lib/swal";
import LoadingSpinner from "@/components/LoadingSpinner";
import MultiSelectDropdown from "@/components/MultiSelectDropdown";
import type { DocumentRow } from "@/types/db";

type RingkasanData = {
  sudahCount: number;
  belumCount: number;
  totalKaryawan: number;
  targetDepts: string[];
  targetPerusahaan?: string[];
  perDept: { dept: string; sudah: number; belum: number }[];
  kuis?: { ada: boolean; peserta: number; rataNilai: number; lulus: number } | null;
};

type PembacaRow = {
  nrp: string;
  nm_karyawan: string | null;
  nm_dept: string | null;
  jabatan_karyawan: string | null;
  read_at?: string;
  kuis?: { skor: number; lulus: boolean } | null;
};

export default function MonitoringPage() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [totalKaryawan, setTotalKaryawan] = useState(0);
  const [docsPage, setDocsPage] = useState(1);
  const [docsTotalPages, setDocsTotalPages] = useState(1);
  const [docsTotal, setDocsTotal] = useState(0);
  const [avgCompliance, setAvgCompliance] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState<ToastState>(null);

  // Add Document Modal (wizard 2 langkah agar form tidak terlalu panjang).
  const [showForm, setShowForm] = useState(false);
  const [formStep, setFormStep] = useState<1 | 2>(1);
  const [judul, setJudul] = useState("");
  const [nomor, setNomor] = useState("");
  const [kategori, setKategori] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [deptOptions, setDeptOptions] = useState<{ dept: string; jumlah: number }[]>([]);
  const [compOptions, setCompOptions] = useState<{ nama: string; jumlah: number }[]>([]);
  const [loadingTarget, setLoadingTarget] = useState(false);
  const [targetDepts, setTargetDepts] = useState<string[]>([]);
  const [targetComps, setTargetComps] = useState<string[]>([]);
  // Wizard tambah dokumen: langkah 1 = data dokumen, langkah 2 = soal kuis.
  function openForm() {
    setFormError("");
    setTargetDepts([]);
    setTargetComps([]);
    setQuizWajib(false);
    setPassingScore(70);
    setKuisSoal([]);
    setFormStep(1);
    setShowForm(true);
    loadTargetOptions();
  }

  function closeForm() {
    if (saving) return;
    setShowForm(false);
    setFormStep(1);
  }

  /** Validasi ringan langkah 1 sebelum lanjut ke langkah 2. */
  function goStep2() {
    if (!judul.trim()) {
      setFormError("Judul dokumen wajib diisi.");
      return;
    }
    setFormError("");
    setFormStep(2);
  }

  // Kuis pemahaman (opsional) saat tambah dokumen.
  type KuisSoalDraft = { pertanyaan: string; opsi: string[]; kunci: number };
  const EMPTY_OPSI = ["", "", "", ""];
  const [quizWajib, setQuizWajib] = useState(false);
  const [passingScore, setPassingScore] = useState(70);
  const [kuisSoal, setKuisSoal] = useState<KuisSoalDraft[]>([]);

  function tambahSoal() {
    if (kuisSoal.length >= 30) return;
    setKuisSoal((p) => [...p, { pertanyaan: "", opsi: [...EMPTY_OPSI], kunci: 0 }]);
  }

  function loadTargetOptions() {
    if (deptOptions.length > 0 || loadingTarget) return;
    setLoadingTarget(true);
    fetch("/api/departemen")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.departemen) setDeptOptions(j.departemen);
        if (j?.perusahaan) setCompOptions(j.perusahaan);
      })
      .catch(() => {})
      .finally(() => setLoadingTarget(false));
  }
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Reader Detail Chart Modal (ringan: hanya /ringkasan)
  const [detailDoc, setDetailDoc] = useState<DocumentRow | null>(null);
  const [loadingRingkasan, setLoadingRingkasan] = useState(false);
  const [ringkasan, setRingkasan] = useState<RingkasanData | null>(null);
  const ringkasanAbortRef = useRef<AbortController | null>(null);

  // Daftar nama pembaca (di bawah grafik): tab Sudah/Belum + cari + halaman.
  const [pembacaRows, setPembacaRows] = useState<PembacaRow[]>([]);
  const [pembacaTab, setPembacaTab] = useState<"sudah" | "belum">("sudah");
  const [pembacaSearch, setPembacaSearch] = useState("");
  const [pembacaPage, setPembacaPage] = useState(1);
  const [pembacaTotalPages, setPembacaTotalPages] = useState(1);
  const [pembacaTotal, setPembacaTotal] = useState(0);
  const [loadingPembaca, setLoadingPembaca] = useState(false);
  const pembacaAbortRef = useRef<AbortController | null>(null);
  // Dilewati sekali saat buka modal (daftar sudah dimuat via openDetail).
  const skipPembacaSearchRef = useRef(false);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<DocumentRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  function showToast(type: "success" | "error", message: string) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  // Export Excel data pembaca 1 dokumen (semua audiens, bukan cuma halaman aktif).
  const [exportingId, setExportingId] = useState<string | null>(null);
  async function exportExcel(d: DocumentRow) {
    if (exportingId) return;
    setExportingId(d.id);
    try {
      const res = await fetch(`/api/dokumen/${d.id}/export`);
      if (!res.ok) {
        // Baca body sekali sebagai teks: server selalu kirim JSON {error},
        // tapi bila yang datang HTML (mis. deploy belum masuk / timeout
        // gateway), tampilkan status HTTP agar jelas.
        const text = await res.text().catch(() => "");
        let msg = `Gagal mengekspor Excel (HTTP ${res.status})`;
        try {
          const j = text ? JSON.parse(text) : null;
          if (j?.error) msg = j.error;
        } catch {
          /* body bukan JSON — pakai pesan HTTP di atas */
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const cd = res.headers.get("content-disposition") ?? "";
      const m = cd.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = m?.[1] ?? `Pembaca_${d.judul.slice(0, 40)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("success", "File Excel pembaca diunduh.");
    } catch (e) {
      showToast("error", (e as Error).message || "Gagal mengekspor Excel");
    } finally {
      setExportingId(null);
    }
  }

  async function load(page = docsPage, search = q, signal?: AbortSignal) {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/dokumen?q=${encodeURIComponent(search.trim())}&page=${page}&limit=20`,
        { signal }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data monitoring");
      if (signal?.aborted) return;
      setDocs(json.dokumen ?? []);
      setTotalKaryawan(json.totalKaryawan ?? 0);
      setDocsPage(json.page ?? page);
      setDocsTotalPages(json.totalPages ?? 1);
      setDocsTotal(json.total ?? 0);
      setAvgCompliance(json.avgCompliance ?? 0);
      setFirstLoadDone(true);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      showToast("error", (e as Error).message || "Gagal memuat data monitoring");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  function gotoDocsPage(page: number) {
    const p = Math.min(Math.max(1, page), docsTotalPages);
    setDocsPage(p);
    load(p);
  }

  // Muat awal + verifikasi peran: halaman ini khusus admin,
  // user umum langsung dilempar ke /baca (server juga menolak via 403).
  const isFirstQ = useRef(true);
  useEffect(() => {
    if (isFirstQ.current) {
      isFirstQ.current = false;
      const ctl = new AbortController();
      load(1, "", ctl.signal);
      // Panaskan daftar dept + perusahaan agar form tambah langsung siap.
      loadTargetOptions();
      fetch("/api/auth/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j?.karyawan) {
            router.replace("/login");
            return;
          }
          if (!j.karyawan.is_admin) {
            router.replace("/baca");
            return;
          }
          setIsAdmin(true);
        })
        .catch(() => {});
      return () => ctl.abort();
    }
    const t = setTimeout(() => {
      setDocsPage(1);
      load(1, q);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!judul.trim()) {
      setFormError("Judul dokumen wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("judul", judul);
      fd.append("nomor_dokumen", nomor);
      fd.append("kategori", kategori);
      fd.append("deskripsi", deskripsi);
      if (targetDepts.length > 0) fd.append("target_depts", JSON.stringify(targetDepts));
      if (targetComps.length > 0) fd.append("target_perusahaan", JSON.stringify(targetComps));
      // Kuis: validasi ringan di client (server validasi ulang secara ketat).
      const soalBersih = kuisSoal
        .map((s) => ({
          pertanyaan: s.pertanyaan.trim(),
          opsi: s.opsi.map((o) => o.trim()).filter(Boolean),
          kunci: s.kunci,
        }))
        .filter((s) => s.pertanyaan.length > 0 || s.opsi.length > 0);
      if (quizWajib) {
        if (soalBersih.length === 0) {
          setFormError("Kuis wajib butuh minimal 1 soal.");
          return;
        }
        for (let i = 0; i < soalBersih.length; i++) {
          const s = soalBersih[i];
          if (!s.pertanyaan) { setFormError(`Soal ${i + 1}: pertanyaan masih kosong.`); return; }
          if (s.opsi.length < 2) { setFormError(`Soal ${i + 1}: butuh minimal 2 opsi jawaban.`); return; }
          if (s.kunci < 0 || s.kunci >= s.opsi.length) { setFormError(`Soal ${i + 1}: pilih kunci jawaban yang valid.`); return; }
        }
        fd.append("kuis", JSON.stringify({ wajib: true, passing: passingScore, soal: soalBersih }));
      } else if (soalBersih.length > 0) {
        fd.append("kuis", JSON.stringify({ wajib: false, passing: passingScore, soal: soalBersih }));
      }
      if (file) fd.append("file", file);
      const res = await fetch("/api/dokumen", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Gagal menambah dokumen");
        return;
      }
      setJudul("");
      setNomor("");
      setKategori("");
      setDeskripsi("");
      setFile(null);
      setTargetDepts([]);
      setTargetComps([]);
      setQuizWajib(false);
      setPassingScore(70);
      setKuisSoal([]);
      setFormStep(1);
      setShowForm(false);
      if (json.storage === "supabase" && file) {
        showToast("error", `Drive gagal (${json.driveWarning || "tidak dikonfigurasi"}) — file tersimpan di cadangan Supabase.`);
      } else {
        await successSwal("Berhasil", "Dokumen baru berhasil ditambahkan.");
      }
      setDocsPage(1);
      load(1);
    } catch {
      setFormError("Terjadi kesalahan saat menyimpan dokumen");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/dokumen?id=${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        showToast("error", "Gagal menghapus dokumen");
        return;
      }
      if (detailDoc?.id === deleteTarget.id) {
        setDetailDoc(null);
        setRingkasan(null);
      }
      setDeleteTarget(null);
      await successSwal("Berhasil", "Dokumen berhasil dihapus.");
      // Kalau halaman jadi kosong (hapus item terakhir), mundur 1 halaman
      if (docs.length <= 1 && docsPage > 1) gotoDocsPage(docsPage - 1);
      else load();
    } catch {
      showToast("error", "Terjadi kesalahan saat menghapus");
    } finally {
      setDeleting(false);
    }
  }

  async function openDetail(doc: DocumentRow) {
    ringkasanAbortRef.current?.abort();
    const ac = new AbortController();
    ringkasanAbortRef.current = ac;

    setDetailDoc(doc);
    setRingkasan(null);
    setLoadingRingkasan(true);
    // Muat juga halaman pertama daftar nama (tab Sudah).
    skipPembacaSearchRef.current = true;
    setPembacaTab("sudah");
    setPembacaSearch("");
    setPembacaPage(1);
    loadPembaca(doc.id, "sudah", "", 1);
    try {
      const res = await fetch(`/api/dokumen/${doc.id}/ringkasan`, {
        signal: ac.signal,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat ringkasan");
      if (!ac.signal.aborted) {
        setRingkasan(json);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      showToast("error", (e as Error).message || "Gagal memuat grafik pembaca");
    } finally {
      if (!ac.signal.aborted) setLoadingRingkasan(false);
    }
  }

  function closeDetail() {
    ringkasanAbortRef.current?.abort();
    pembacaAbortRef.current?.abort();
    setDetailDoc(null);
    setRingkasan(null);
    setLoadingRingkasan(false);
    setPembacaRows([]);
    setPembacaSearch("");
    setPembacaPage(1);
  }

  async function loadPembaca(
    docId: string,
    tab: "sudah" | "belum",
    search: string,
    page: number
  ) {
    pembacaAbortRef.current?.abort();
    const ac = new AbortController();
    pembacaAbortRef.current = ac;
    setLoadingPembaca(true);
    try {
      const res = await fetch(
        `/api/dokumen/${docId}/pembaca?tab=${tab}&q=${encodeURIComponent(search.trim())}&page=${page}&limit=20`,
        { signal: ac.signal }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat daftar pembaca");
      if (ac.signal.aborted) return;
      setPembacaRows(json.rows ?? []);
      setPembacaPage(json.page ?? page);
      setPembacaTotalPages(json.totalPages ?? 1);
      setPembacaTotal(json.total ?? 0);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      showToast("error", (e as Error).message || "Gagal memuat daftar pembaca");
      setPembacaRows([]);
    } finally {
      if (!ac.signal.aborted) setLoadingPembaca(false);
    }
  }

  // Debounce pencarian nama (reset ke halaman 1 setelah 350ms berhenti mengetik)
  useEffect(() => {
    if (!detailDoc) return;
    if (skipPembacaSearchRef.current) {
      skipPembacaSearchRef.current = false;
      return;
    }
    const t = setTimeout(() => {
      setPembacaPage(1);
      loadPembaca(detailDoc.id, pembacaTab, pembacaSearch, 1);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pembacaSearch]);

  function switchPembacaTab(tab: "sudah" | "belum") {
    if (!detailDoc || tab === pembacaTab) return;
    setPembacaTab(tab);
    setPembacaPage(1);
    loadPembaca(detailDoc.id, tab, pembacaSearch, 1);
  }

  function gotoPembacaPage(page: number) {
    if (!detailDoc) return;
    const p = Math.min(Math.max(1, page), pembacaTotalPages);
    setPembacaPage(p);
    loadPembaca(detailDoc.id, pembacaTab, pembacaSearch, p);
  }

  return (
    <>
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        {/* Page Header */}
        <div className="mb-5 sm:mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Monitoring Dokumen — SIRDOK
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Kelola dokumen internal dan pantau tingkat kepatuhan baca karyawan.
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={openForm}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 active:scale-[0.99] cursor-pointer"
            >
              <IconPlus className="h-4 w-4" />
              <span>Tambah Dokumen</span>
            </button>
          )}
        </div>

        {/* KPI Cards */}
        <div className="mb-5 sm:mb-6 grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Dokumen
              </span>
              <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <IconFileText className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-bold text-slate-900">
              {loading ? "—" : docsTotal}
            </p>
            <p className="mt-1 hidden sm:block text-xs text-slate-500">
              Dokumen aktif dipantau
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Karyawan
              </span>
              <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <IconUsers className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-bold text-slate-900">
              {loading ? "—" : totalKaryawan}
            </p>
            <p className="mt-1 hidden sm:block text-xs text-slate-500">
              Target pembaca terdaftar
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-400 truncate">
                Kepatuhan
              </span>
              <div className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <IconBarChart className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-bold text-slate-900">
              {loading ? "—" : `${avgCompliance}%`}
            </p>
            <div className="mt-2 sm:mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${avgCompliance}%` }}
              />
            </div>
          </div>
        </div>

        {/* Search Bar */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari judul, nomor dokumen, atau kategori..."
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
            Menampilkan {docs.length} dari {docsTotal} dokumen • Halaman{" "}
            {docsPage} dari {docsTotalPages}
          </span>
        </div>

        {/* Documents Table */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          {loading && !firstLoadDone ? (
            <div className="divide-y divide-slate-100">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4 p-5 animate-pulse">
                  <div className="space-y-2 flex-1 max-w-sm">
                    <div className="h-4 w-3/4 rounded bg-slate-200" />
                    <div className="h-3 w-1/3 rounded bg-slate-100" />
                  </div>
                  <div className="h-5 w-20 rounded-full bg-slate-100" />
                  <div className="h-4 w-28 rounded bg-slate-200" />
                  <div className="h-8 w-32 rounded-lg bg-slate-200" />
                </div>
              ))}
            </div>
          ) : docs.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <IconFileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {q ? "Dokumen tidak ditemukan" : "Belum ada dokumen"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {q
                  ? `Tidak ada dokumen yang cocok dengan "${q}".`
                  : "Klik tombol Tambah Dokumen untuk mengunggah dokumen pertama."}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-slate-100">
                {docs.map((d) => {
                  const totalBaca = d.total_baca ?? 0;
                  const audience = d.audience ?? totalKaryawan;
                  const targets = (Array.isArray(d.target_depts) ? d.target_depts : []).map(String);
                  const compTargets = (Array.isArray((d as { target_perusahaan?: unknown }).target_perusahaan)
                    ? (d.target_perusahaan as unknown[])
                    : []
                  ).map(String);

                  return (
                    <div key={d.id} className="p-4 space-y-3 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          onClick={() => openDetail(d)}
                          className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600 transition-colors cursor-pointer leading-snug"
                        >
                          {d.judul}
                        </button>
                        {d.kategori && (
                          <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {d.kategori}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1">
                        <TargetChips depts={targets} comps={compTargets} />
                      </div>

                      {(d.nomor_dokumen || d.file_name) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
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

                      <div>
                        {totalBaca > 0 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            <IconCheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{totalBaca.toLocaleString("id-ID")}/{audience.toLocaleString("id-ID")} sudah membaca</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">
                            <span>Belum ada pembaca{audience > 0 ? ` dari ${audience.toLocaleString("id-ID")}` : ""}</span>
                          </span>
                        )}
                      </div>

                      <div className={`grid gap-2 pt-2 border-t border-slate-100 ${isAdmin ? "grid-cols-2" : "grid-cols-1"}`}>
                        <button
                          onClick={() => openDetail(d)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-600 cursor-pointer"
                        >
                          <IconEye className="h-3.5 w-3.5" />
                          <span>Pembaca</span>
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => setDeleteTarget(d)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-600 shadow-2xs transition-colors hover:bg-red-50 cursor-pointer"
                          >
                            <IconTrash className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                        <button
                          onClick={() => exportExcel(d)}
                          disabled={exportingId === d.id}
                          className="col-span-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 shadow-2xs transition-colors hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                        >
                          {exportingId === d.id ? (
                            <IconSpinner className="h-3.5 w-3.5" />
                          ) : (
                            <IconDownload className="h-3.5 w-3.5" />
                          )}
                          <span>{exportingId === d.id ? "Menyiapkan Excel..." : "Export Excel"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-blue-700 text-xs font-semibold text-white">
                    <tr>
                      <th className="px-6 py-3.5">Dokumen</th>
                      <th className="px-4 py-3.5">Kategori</th>
                      <th className="px-4 py-3.5">Sudah Membaca</th>
                      <th className="px-6 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {docs.map((d) => {
                      const totalBaca = d.total_baca ?? 0;
                      const audience = d.audience ?? totalKaryawan;
                      const targets = (Array.isArray(d.target_depts) ? d.target_depts : []).map(String);
                      const compTargets = (Array.isArray((d as { target_perusahaan?: unknown }).target_perusahaan)
                        ? (d.target_perusahaan as unknown[])
                        : []
                      ).map(String);

                      return (
                        <tr
                          key={d.id}
                          className="transition-colors hover:bg-slate-50/80"
                        >
                          <td className="px-6 py-4">
                            <button
                              onClick={() => openDetail(d)}
                              className="text-left font-semibold text-slate-900 hover:text-blue-600 transition-colors cursor-pointer"
                            >
                              {d.judul}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              {d.nomor_dokumen && (
                                <span className="font-mono text-slate-600">
                                  {d.nomor_dokumen}
                                </span>
                              )}
                              {d.file_name && (
                                <span className="text-slate-400 truncate max-w-[220px]">
                                  • {d.file_name}
                                </span>
                              )}
                                <TargetChips depts={targets.map(String)} comps={compTargets.map(String)} />
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            {d.kategori ? (
                              <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                                {d.kategori}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            {totalBaca > 0 ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 whitespace-nowrap">
                                <IconCheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                                <span>{totalBaca.toLocaleString("id-ID")}/{audience.toLocaleString("id-ID")} sudah membaca</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500 whitespace-nowrap">
                                <span>Belum ada pembaca{audience > 0 ? ` dari ${audience.toLocaleString("id-ID")}` : ""}</span>
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => openDetail(d)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-600 cursor-pointer"
                              >
                                <IconEye className="h-3.5 w-3.5" />
                                <span>Pembaca</span>
                              </button>
                              <button
                                onClick={() => exportExcel(d)}
                                disabled={exportingId === d.id}
                                title="Unduh data pembaca sebagai Excel (.xlsx)"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-700 shadow-2xs transition-colors hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                              >
                                {exportingId === d.id ? (
                                  <IconSpinner className="h-3.5 w-3.5" />
                                ) : (
                                  <IconDownload className="h-3.5 w-3.5" />
                                )}
                                <span>{exportingId === d.id ? "Menyiapkan..." : "Excel"}</span>
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => setDeleteTarget(d)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 shadow-2xs transition-colors hover:bg-red-50 cursor-pointer"
                                >
                                  <IconTrash className="h-3.5 w-3.5" />
                                  <span>Hapus</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination */}
          {firstLoadDone && docsTotalPages > 1 && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-6">
              <p className="text-center sm:text-left text-xs text-slate-500">
                Halaman {docsPage} dari {docsTotalPages} • {docsTotal} dokumen
              </p>
              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  onClick={() => gotoDocsPage(docsPage - 1)}
                  disabled={docsPage <= 1 || loading}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  ← Sebelumnya
                </button>
                <button
                  onClick={() => gotoDocsPage(docsPage + 1)}
                  disabled={docsPage >= docsTotalPages || loading}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Berikutnya →
                </button>
              </div>
            </div>
          )}
          {/* Overlay spinner tengah saat ganti halaman/cari — konten lama tetap tampil */}
          {loading && firstLoadDone && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
              <LoadingSpinner size={44} label="Memuat dokumen..." />
            </div>
          )}
        </div>
      </main>

      {/* Add Document Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fade-in"
          onClick={closeForm}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 shrink-0">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {formStep === 1 ? "Tambah Dokumen Baru" : "Soal Kuis Pemahaman"}
                </h2>
                <p className="text-xs text-slate-500">
                  {formStep === 1
                    ? "Langkah 1 dari 2 — Data dokumen"
                    : "Langkah 2 dari 2 — Pertanyaan & kunci jawaban"}
                </p>
              </div>
              <button
                onClick={closeForm}
                disabled={saving}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
                aria-label="Tutup"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>
            {/* Indikator langkah */}
            <div className="flex items-center gap-2 px-6 pt-4 shrink-0" aria-hidden="true">
              <div className={`h-1.5 flex-1 rounded-full ${formStep >= 1 ? "bg-blue-600" : "bg-slate-200"}`} />
              <div className={`h-1.5 flex-1 rounded-full ${formStep >= 2 ? "bg-blue-600" : "bg-slate-200"}`} />
            </div>

            <form onSubmit={handleAdd} className="min-h-0 flex-1 overflow-y-auto p-6 space-y-4">
              {formStep === 1 ? (
                <>
              <div>
                <label htmlFor="doc-judul" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Judul Dokumen <span className="text-blue-500">*</span>
                </label>
                <input
                  id="doc-judul"
                  value={judul}
                  onChange={(e) => {
                    setJudul(e.target.value);
                    if (formError) setFormError("");
                  }}
                  placeholder="cth: SOP Keselamatan Kerja Area Tambang"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="doc-nomor" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Nomor Dokumen
                  </label>
                  <input
                    id="doc-nomor"
                    value={nomor}
                    onChange={(e) => setNomor(e.target.value)}
                    placeholder="cth: SOP-HSE-012"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
                <div>
                  <label htmlFor="doc-kategori" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Kategori
                  </label>
                  <input
                    id="doc-kategori"
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value)}
                    placeholder="cth: HSE / HR / Operasional"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="doc-deskripsi" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Deskripsi / Ringkasan
                </label>
                <textarea
                  id="doc-deskripsi"
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  placeholder="Jelaskan secara singkat isi atau tujuan dokumen ini..."
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <MultiSelectDropdown
                  id="doc-dept"
                  label="Terbatas untuk Departemen"
                  placeholder="Semua departemen"
                  options={deptOptions.map((d) => ({
                    value: d.dept,
                    label: d.dept,
                    hint: `${d.jumlah} org`,
                  }))}
                  selected={targetDepts}
                  onChange={setTargetDepts}
                  loading={loadingTarget}
                />
                <MultiSelectDropdown
                  id="doc-comp"
                  label="Terbatas untuk Perusahaan"
                  placeholder="Semua perusahaan"
                  options={compOptions.map((c) => ({
                    value: c.nama,
                    label: c.nama,
                    hint: `${c.jumlah} org`,
                  }))}
                  selected={targetComps}
                  onChange={setTargetComps}
                  loading={loadingTarget}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Kuis Pemahaman</p>
                    <p className="text-[11px] text-slate-400">Uji apakah karyawan benar-benar memahami dokumen</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={quizWajib}
                    onClick={() => setQuizWajib((v) => !v)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${quizWajib ? "bg-blue-600" : "bg-slate-300"}`}
                    aria-label="Wajibkan kuis"
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${quizWajib ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>

                {quizWajib && (
                  <>
                    <div className="flex items-center gap-2">
                      <label htmlFor="doc-passing" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                        Nilai lulus (%)
                      </label>
                      <input
                        id="doc-passing"
                        type="number"
                        min={0}
                        max={100}
                        value={passingScore}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setPassingScore(Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 70);
                        }}
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-500"
                      />
                      <span className="text-[11px] text-slate-400">default 70</span>
                    </div>

                    {kuisSoal.length > 0 ? (
                      <p className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-800">
                        <span className="font-bold">{kuisSoal.length} soal</span> sudah disiapkan — klik <span className="font-bold">Lanjut</span> untuk melihat / menambah soal di langkah 2.
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">Aktifkan lalu klik Lanjut untuk mengisi pertanyaan di langkah 2.</p>
                    )}
                  </>
                )}
              </div>

              <div>
                <span id="doc-file-label" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Lampiran File (PDF / Gambar, maks 10MB)
                </span>
                <label htmlFor="doc-file" aria-labelledby="doc-file-label" className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/30">
                  <IconUploadCloud className="h-7 w-7 text-blue-500 mb-1.5" />
                  {file ? (
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-slate-800">
                        {file.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {(file.size / 1024).toFixed(1)} KB • Klik untuk ganti file
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-slate-700">
                        Pilih file dari perangkat Anda
                      </p>
                      <p className="text-xs text-slate-400">
                        Disarankan format PDF untuk pratinjau langsung
                      </p>
                    </div>
                  )}
                  <input
                    id="doc-file"
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f) {
                        if (f.size > 10 * 1024 * 1024) {
                          setFormError("Ukuran file maksimal 10MB.");
                          e.target.value = "";
                          return;
                        }
                        if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(f.type.toLowerCase())) {
                          setFormError("Tipe file harus PDF atau gambar (PNG/JPG/WebP).");
                          e.target.value = "";
                          return;
                        }
                        if (formError) setFormError("");
                      }
                      setFile(f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Daftar Pertanyaan <span className="normal-case font-normal text-slate-400">({kuisSoal.length}/30)</span>
                </p>
                <p className="mb-3 text-[11px] text-slate-400">Klik lingkaran di kiri opsi untuk menandai kunci jawaban yang benar.</p>
                <div className="space-y-3">
                  {kuisSoal.map((s, si) => (
                    <div key={si} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">Soal {si + 1}</span>
                        <button
                          type="button"
                          onClick={() => setKuisSoal((p) => p.filter((_, i) => i !== si))}
                          className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                      <textarea
                        value={s.pertanyaan}
                        onChange={(e) =>
                          setKuisSoal((p) => p.map((x, i) => (i === si ? { ...x, pertanyaan: e.target.value } : x)))
                        }
                        placeholder="Tulis pertanyaan..."
                        rows={2}
                        className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                      />
                      <div className="space-y-1.5">
                        {s.opsi.map((op, oi) => (
                          <label key={oi} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name={`kunci-step2-${si}`}
                              checked={s.kunci === oi}
                              onChange={() =>
                                setKuisSoal((p) => p.map((x, i) => (i === si ? { ...x, kunci: oi } : x)))
                              }
                              className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                              aria-label={`Jadikan opsi ${oi + 1} sebagai kunci`}
                            />
                            <input
                              value={op}
                              onChange={(e) =>
                                setKuisSoal((p) =>
                                  p.map((x, i) =>
                                    i === si
                                      ? { ...x, opsi: x.opsi.map((o, j) => (j === oi ? e.target.value : o)) }
                                      : x
                                  )
                                )
                              }
                              placeholder={`Opsi ${String.fromCharCode(65 + oi)}${oi === 0 ? " (klik lingkaran untuk kunci)" : ""}`}
                              className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  {kuisSoal.length === 0 && (
                    <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-400">
                      Belum ada pertanyaan. Klik tombol di bawah untuk menambah soal pertama.
                    </p>
                  )}
                  {kuisSoal.length < 30 && (
                    <button
                      type="button"
                      onClick={tambahSoal}
                      className="w-full rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 hover:border-blue-400 hover:text-blue-700 transition-colors cursor-pointer"
                    >
                      + Tambah Pertanyaan
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

              {formError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  <IconAlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                {formStep === 1 ? (
                  quizWajib ? (
                    <button
                      type="button"
                      onClick={goStep2}
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                    >
                      <span>Lanjut Isi Soal</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? (
                        <>
                          <IconSpinner className="h-4 w-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <span>Simpan Dokumen</span>
                      )}
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => { setFormError(""); setFormStep(1); }}
                      disabled={saving}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      ← Kembali
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? (
                        <>
                          <IconSpinner className="h-4 w-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <span>Simpan Dokumen</span>
                      )}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reader Detail Chart Modal */}
      {detailDoc && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs animate-fade-in"
          onClick={closeDetail}
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-chart-title"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2
                  id="detail-chart-title"
                  className="text-base sm:text-lg font-semibold text-slate-900 truncate"
                >
                  {detailDoc.judul}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Statistik & diagram kepatuhan baca dokumen
                  {detailDoc.nomor_dokumen ? ` • ${detailDoc.nomor_dokumen}` : ""}
                </p>
              </div>
              <button
                onClick={closeDetail}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup modal"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
              {loadingRingkasan || !ringkasan ? (
                <div className="flex h-64 items-center justify-center">
                  <LoadingSpinner size={44} label="Memuat diagram kepatuhan..." />
                </div>
              ) : (() => {
                const total = Math.max(0, ringkasan.sudahCount + ringkasan.belumCount);
                const pctSudah = total > 0 ? Math.round((ringkasan.sudahCount / total) * 100) : 0;
                const pctBelum = total > 0 ? Math.max(0, 100 - pctSudah) : 0;
                // Satu tampilan proporsi: dokumen bertarget → rincian per dept
                // (di posisi donut); dokumen umum → donut keseluruhan.
                const isTargeted =
                  ringkasan.targetDepts.length > 0 ||
                  (ringkasan.targetPerusahaan ?? []).length > 0;
                const radius = 46;
                const circumference = 2 * Math.PI * radius;
                const sudahDash = (ringkasan.sudahCount / Math.max(1, total)) * circumference;

                return (
                  <>
                    {/* 3 Ringkasan Angka */}
                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 sm:p-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                          <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Sudah</span>
                        </div>
                        <p className="mt-1.5 text-xl sm:text-2xl font-bold text-emerald-900">
                          {ringkasan.sudahCount.toLocaleString("id-ID")}
                        </p>
                        <p className="text-[11px] font-medium text-emerald-700/80">
                          {pctSudah}% dari target
                        </p>
                      </div>

                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 sm:p-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                          <IconClock className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Belum</span>
                        </div>
                        <p className="mt-1.5 text-xl sm:text-2xl font-bold text-amber-900">
                          {ringkasan.belumCount.toLocaleString("id-ID")}
                        </p>
                        <p className="text-[11px] font-medium text-amber-700/80">
                          {pctBelum}% tersisa
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <IconUsers className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Total Target</span>
                        </div>
                        <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900">
                          {total.toLocaleString("id-ID")}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 truncate">
                          {ringkasan.targetDepts.length > 0
                            ? `${ringkasan.targetDepts.length} departemen`
                            : "Semua departemen"}
                        </p>
                      </div>
                    </div>

                    {/* Satu tampilan proporsi: bertarget → rincian per dept di sini;
                        umum → donut keseluruhan di sini. */}
                    {isTargeted && ringkasan.perDept.length > 0 ? (
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Proporsi Kepatuhan per Departemen
                          </h3>
                          <p className="text-xs text-slate-500">
                            Perbandingan kepatuhan baca tiap departemen target.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-slate-500">
                            Target:
                          </span>
                          <TargetChips depts={ringkasan.targetDepts} comps={ringkasan.targetPerusahaan ?? []} max={3} />
                        </div>
                        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                          {ringkasan.perDept.map((r) => {
                            const tot = r.sudah + r.belum;
                            const pct = tot > 0 ? Math.round((r.sudah / tot) * 100) : 0;
                            return (
                              <div key={r.dept} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-bold text-slate-700">
                                    {r.dept}
                                  </span>
                                  <span className="text-slate-500">
                                    <span className="font-semibold text-emerald-700">
                                      {r.sudah.toLocaleString("id-ID")}
                                    </span>{" "}
                                    / {tot.toLocaleString("id-ID")} ({pct}%)
                                  </span>
                                </div>
                                <div className="h-2.5 w-full overflow-hidden rounded-full bg-amber-100">
                                  <div
                                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
                      {/* Donut proporsi keseluruhan (hanya bila tanpa target) */}
                      <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-7">
                        <div className="relative h-32 w-32 shrink-0">
                          <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
                            <circle
                              cx="60"
                              cy="60"
                              r={radius}
                              fill="none"
                              stroke="#fde68a"
                              strokeWidth="16"
                            />
                            {ringkasan.sudahCount > 0 && (
                              <circle
                                cx="60"
                                cy="60"
                                r={radius}
                                fill="none"
                                stroke="#059669"
                                strokeWidth="16"
                                strokeLinecap="round"
                                strokeDasharray={`${sudahDash} ${circumference}`}
                              />
                            )}
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-2xl font-bold text-slate-900">
                              {pctSudah}%
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Dibaca
                            </span>
                          </div>
                        </div>

                        <div className="flex-1 w-full space-y-3">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              Proporsi Kepatuhan Baca
                            </h3>
                            <p className="text-xs text-slate-500">
                              Perbandingan karyawan yang sudah mengonfirmasi baca dan yang belum.
                            </p>
                          </div>

                          {/* Stacked Horizontal Bar */}
                          <div className="space-y-1.5">
                            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-amber-200/80">
                              <div
                                className="h-full bg-emerald-600 transition-all duration-500"
                                style={{ width: `${pctSudah}%` }}
                                title={`Sudah membaca: ${pctSudah}%`}
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                                Sudah ({pctSudah}%)
                              </span>
                              <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                                <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
                                Belum ({pctBelum}%)
                              </span>
                            </div>
                          </div>

                          {ringkasan.targetDepts.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[11px] font-medium text-slate-500">
                                Target:
                              </span>
                              {ringkasan.targetDepts.map((dept) => (
                                <span
                                  key={`d-${dept}`}
                                  className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200"
                                >
                                  {dept}
                                </span>
                              ))}
                              {(ringkasan.targetPerusahaan ?? []).map((c) => (
                                <span
                                  key={`c-${c}`}
                                  className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    )}

                    {/* Ringkasan kuis (hanya bila dokumen punya kuis) */}
                    {ringkasan.kuis?.ada ? (
                      <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Hasil Kuis Pemahaman
                          </h3>
                          <span className="text-xs text-slate-500">
                            {ringkasan.kuis.peserta} peserta • 1x kesempatan
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-white p-2.5 border border-slate-200">
                            <p className="text-lg font-bold text-indigo-700">{ringkasan.kuis.rataNilai}</p>
                            <p className="text-[11px] text-slate-500">Rata-rata nilai</p>
                          </div>
                          <div className="rounded-xl bg-white p-2.5 border border-slate-200">
                            <p className="text-lg font-bold text-emerald-700">{ringkasan.kuis.lulus}</p>
                            <p className="text-[11px] text-slate-500">Lulus</p>
                          </div>
                          <div className="rounded-xl bg-white p-2.5 border border-slate-200">
                            <p className="text-lg font-bold text-amber-700">{Math.max(0, ringkasan.kuis.peserta - ringkasan.kuis.lulus)}</p>
                            <p className="text-[11px] text-slate-500">Belum lulus</p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-2.5 text-center text-[11px] text-slate-400">
                        Dokumen ini tidak memakai kuis — aktifkan saat tambah dokumen untuk menguji pemahaman.
                      </p>
                    )}

                    {/* Daftar Nama Karyawan (Sudah / Belum membaca) */}
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Daftar Karyawan
                        </h3>
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                          <button
                            onClick={() => switchPembacaTab("sudah")}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                              pembacaTab === "sudah"
                                ? "bg-emerald-600 text-white shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Sudah
                            <span className={`rounded-full px-1.5 text-[10px] ${pembacaTab === "sudah" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                              {ringkasan.sudahCount.toLocaleString("id-ID")}
                            </span>
                          </button>
                          <button
                            onClick={() => switchPembacaTab("belum")}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                              pembacaTab === "belum"
                                ? "bg-amber-500 text-white shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Belum
                            <span className={`rounded-full px-1.5 text-[10px] ${pembacaTab === "belum" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                              {ringkasan.belumCount.toLocaleString("id-ID")}
                            </span>
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          value={pembacaSearch}
                          onChange={(e) => setPembacaSearch(e.target.value)}
                          placeholder="Cari nama / NRP / dept..."
                          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                        {loadingPembaca ? (
                          <div className="flex h-40 items-center justify-center">
                            <LoadingSpinner size={36} label="Memuat daftar..." />
                          </div>
                        ) : pembacaRows.length === 0 ? (
                          <div className="py-8 text-center text-sm text-slate-500">
                            {pembacaSearch
                              ? "Tidak ada karyawan yang sesuai pencarian."
                              : pembacaTab === "sudah"
                                ? "Belum ada karyawan yang membaca dokumen ini."
                                : "Semua karyawan sudah membaca dokumen ini."}
                          </div>
                        ) : (
                          pembacaRows.map((k) => {
                            const initials = (k.nm_karyawan || k.nrp)
                              .split(" ")
                              .slice(0, 2)
                              .map((s) => s[0])
                              .join("")
                              .toUpperCase();
                            return (
                              <div key={k.nrp} className="flex items-center justify-between gap-3 px-3 py-2.5">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${pembacaTab === "sudah" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                                    {initials}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-slate-900 truncate">
                                      {k.nm_karyawan || "Tanpa Nama"}
                                    </p>
                                    <p className="text-xs text-slate-500 truncate">
                                      NRP {k.nrp}
                                      {k.nm_dept ? ` • ${k.nm_dept}` : ""}
                                      {k.jabatan_karyawan ? ` • ${k.jabatan_karyawan}` : ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {k.kuis && (
                                    <span
                                      title={`Nilai kuis: ${k.kuis.skor} • ${k.kuis.lulus ? "Lulus" : "Belum lulus"}`}
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${k.kuis.lulus ? "bg-indigo-100 text-indigo-700" : "bg-orange-100 text-orange-700"}`}
                                    >
                                      {k.kuis.skor}
                                    </span>
                                  )}
                                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${pembacaTab === "sudah" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                                    {pembacaTab === "sudah" ? "Sudah" : "Belum"}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {pembacaTotalPages > 1 && (
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <p>Halaman {pembacaPage} dari {pembacaTotalPages} • {pembacaTotal} data</p>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => gotoPembacaPage(pembacaPage - 1)}
                              disabled={pembacaPage <= 1 || loadingPembaca}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                            >
                              ←
                            </button>
                            <button
                              onClick={() => gotoPembacaPage(pembacaPage + 1)}
                              disabled={pembacaPage >= pembacaTotalPages || loadingPembaca}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                            >
                              →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6">
              <button
                onClick={closeDetail}
                className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fade-in"
          onClick={() => !deleting && setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <IconTrash className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Hapus Dokumen?
                </h3>
                <p className="mt-1 text-sm text-slate-500 leading-relaxed">
                  Dokumen{" "}
                  <span className="font-semibold text-slate-800">
                    &ldquo;{deleteTarget.judul}&rdquo;
                  </span>{" "}
                  beserta seluruh riwayat pembacaannya akan dihapus permanen.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? (
                  <>
                    <IconSpinner className="h-4 w-4 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <span>Ya, Hapus</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
