"use client";

import { useEffect, useState } from "react";
import type { DocumentRow } from "@/types/db";

export default function MonitoringPage() {
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [totalKaryawan, setTotalKaryawan] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [pembaca, setPembaca] = useState<{ sudahBaca: { nrp: string; nm_karyawan: string | null }[]; belumBaca: number } | null>(null);

  // form state
  const [judul, setJudul] = useState("");
  const [nomor, setNomor] = useState("");
  const [kategori, setKategori] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/dokumen");
    const json = await res.json();
    setDocs(json.dokumen ?? []);
    setTotalKaryawan(json.totalKaryawan ?? 0);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!judul.trim()) return alert("Judul wajib diisi");
    setSaving(true);
    const fd = new FormData();
    fd.append("judul", judul);
    fd.append("nomor_dokumen", nomor);
    fd.append("kategori", kategori);
    fd.append("deskripsi", deskripsi);
    if (file) fd.append("file", file);
    const res = await fetch("/api/dokumen", { method: "POST", body: fd });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) return alert(json.error || "Gagal menambah");
    setJudul(""); setNomor(""); setKategori(""); setDeskripsi(""); setFile(null);
    setShowForm(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus dokumen ini? Riwayat bacanya ikut terhapus.")) return;
    const res = await fetch(`/api/dokumen?id=${id}`, { method: "DELETE" });
    if (!res.ok) return alert("Gagal menghapus");
    if (detailId === id) { setDetailId(null); setPembaca(null); }
    load();
  }

  async function openDetail(id: string) {
    setDetailId(id);
    setPembaca(null);
    const res = await fetch(`/api/dokumen/${id}/pembaca`);
    const json = await res.json();
    setPembaca({ sudahBaca: json.sudahBaca ?? [], belumBaca: (json.belumBaca ?? []).length });
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  if (loading) return <p className="p-6">Memuat...</p>;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Monitoring Dokumen</h1>
          <p className="text-sm text-zinc-500">Total karyawan: {totalKaryawan}</p>
        </div>
        <div className="flex gap-2">
          <a href="/baca" className="rounded-lg border px-4 py-2 text-sm">Baca Dokumen</a>
          <button onClick={() => setShowForm(!showForm)} className="rounded-lg bg-black px-4 py-2 text-sm text-white">
            + Tambah
          </button>
          <button onClick={logout} className="rounded-lg border px-4 py-2 text-sm">Keluar</button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleAdd} className="mt-4 rounded-xl border bg-white p-4">
          <h2 className="font-medium">Dokumen baru</h2>
          <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="Judul *" className="mt-2 w-full rounded-lg border px-3 py-2" />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input value={nomor} onChange={(e) => setNomor(e.target.value)} placeholder="Nomor dokumen" className="rounded-lg border px-3 py-2" />
            <input value={kategori} onChange={(e) => setKategori(e.target.value)} placeholder="Kategori" className="rounded-lg border px-3 py-2" />
          </div>
          <textarea value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Deskripsi" className="mt-2 w-full rounded-lg border px-3 py-2" rows={3} />
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-2 text-sm" />
          <button disabled={saving} className="mt-3 rounded-lg bg-black px-4 py-2 text-sm text-white disabled:opacity-50">
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </form>
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="px-3 py-2">Judul</th>
              <th className="px-3 py-2">Kategori</th>
              <th className="px-3 py-2">Dibaca</th>
              <th className="px-3 py-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => {
              const pct = totalKaryawan > 0 ? Math.round(((d.total_baca ?? 0) / totalKaryawan) * 100) : 0;
              return (
                <tr key={d.id} className="border-t">
                  <td className="px-3 py-2">
                    <button onClick={() => openDetail(d.id)} className="font-medium underline-offset-2 hover:underline text-left">
                      {d.judul}
                    </button>
                    {d.nomor_dokumen && <div className="text-xs text-zinc-500">{d.nomor_dokumen}</div>}
                  </td>
                  <td className="px-3 py-2">{d.kategori ?? "-"}</td>
                  <td className="px-3 py-2">
                    <div className="text-xs">{d.total_baca ?? 0}/{totalKaryawan} ({pct}%)</div>
                    <div className="h-1.5 w-24 overflow-hidden rounded bg-zinc-200">
                      <div className="h-full bg-green-600" style={{ width: `${pct}%` }} />
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <button onClick={() => openDetail(d.id)} className="mr-2 rounded border px-2 py-1 text-xs">Detail</button>
                    <button onClick={() => handleDelete(d.id)} className="rounded border border-red-300 px-2 py-1 text-xs text-red-600">Hapus</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {docs.length === 0 && <p className="p-4 text-sm text-zinc-500">Belum ada dokumen.</p>}
      </div>

      {detailId && (
        <div className="mt-4 rounded-xl border bg-white p-4">
          <h2 className="font-medium">Siapa sudah membaca</h2>
          {!pembaca && <p className="text-sm text-zinc-500">Memuat...</p>}
          {pembaca && (
            <>
              <p className="text-sm">Sudah: {pembaca.sudahBaca.length} • Belum: {pembaca.belumBaca}</p>
              <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5 text-sm">
                {pembaca.sudahBaca.map((k) => (
                  <li key={k.nrp}>{k.nrp} — {k.nm_karyawan}</li>
                ))}
              </ul>
              <button onClick={() => { setDetailId(null); setPembaca(null); }} className="mt-2 rounded border px-3 py-1 text-sm">Tutup</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
