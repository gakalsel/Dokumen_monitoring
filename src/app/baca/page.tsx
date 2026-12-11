"use client";

import { useEffect, useMemo, useState } from "react";
import DokumenDetailModal from "@/components/DokumenDetailModal";
import type { DocumentRow } from "@/types/db";

type Row = DocumentRow & { read_at: string | null };

export default function BacaPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"semua" | "belum" | "sudah">("semua");
  const [selected, setSelected] = useState<Row | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/baca");
    const json = await res.json();
    setRows(json.dokumen ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function tandaiBaca(id: string) {
    const res = await fetch(`/api/dokumen/${id}/baca`, { method: "POST" });
    if (!res.ok) return alert("Gagal menandai");
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, read_at: new Date().toISOString() } : r)));
    setSelected((s) => (s && s.id === id ? { ...s, read_at: new Date().toISOString() } : s));
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const filtered = useMemo(() => {
    const query = q.toLowerCase();
    return rows.filter((r) => {
      if (filter === "belum" && r.read_at) return false;
      if (filter === "sudah" && !r.read_at) return false;
      if (query && !(`${r.judul} ${r.nomor_dokumen ?? ""} ${r.kategori ?? ""}`.toLowerCase().includes(query))) return false;
      return true;
    });
  }, [rows, q, filter]);

  const belum = filtered.filter((r) => !r.read_at).length;

  if (loading) return <p className="p-6">Memuat dokumen...</p>;

  return (
    <div className="mx-auto max-w-4xl p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Baca Dokumen</h1>
          <p className="text-sm text-zinc-500">Belum dibaca: {belum} dari {rows.length}</p>
        </div>
        <div className="flex gap-2">
          <a href="/monitoring" className="rounded-lg border px-4 py-2 text-sm">Monitoring</a>
          <button onClick={logout} className="rounded-lg border px-4 py-2 text-sm">Keluar</button>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari judul / nomor / kategori..."
          className="flex-1 rounded-lg border px-3 py-2 text-sm"
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="rounded-lg border px-3 py-2 text-sm">
          <option value="semua">Semua</option>
          <option value="belum">Belum dibaca</option>
          <option value="sudah">Sudah dibaca</option>
        </select>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Dokumen</th>
              <th className="px-3 py-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((d) => (
              <tr key={d.id} className={`border-t ${!d.read_at ? "bg-yellow-50/50" : ""}`}>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-1 text-xs ${d.read_at ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-800"}`}>
                    {d.read_at ? "Sudah" : "Belum"}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{d.judul}</div>
                  <div className="text-xs text-zinc-500">{[d.nomor_dokumen, d.kategori].filter(Boolean).join(" • ")}</div>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <button onClick={() => setSelected(d)} className="mr-2 rounded border px-2 py-1 text-xs">Detail</button>
                  {!d.read_at && (
                    <button onClick={() => tandaiBaca(d.id)} className="rounded bg-black px-2 py-1 text-xs text-white">
                      Tandai dibaca
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-4 text-sm text-zinc-500">Tidak ada dokumen.</p>}
      </div>

      {selected && (
        <DokumenDetailModal
          dokumen={selected}
          readAt={selected.read_at}
          onClose={() => setSelected(null)}
          onTandaiBaca={tandaiBaca}
        />
      )}
    </div>
  );
}
