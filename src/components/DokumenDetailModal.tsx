"use client";

import { useEffect, useState } from "react";
import type { DocumentRow } from "@/types/db";

type Props = {
  dokumen: DocumentRow;
  readAt: string | null;
  onTandaiBaca: (id: string) => void;
  onClose: () => void;
};

export default function DokumenDetailModal({ dokumen, readAt, onTandaiBaca, onClose }: Props) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!dokumen.file_url) return;
    fetch(`/api/dokumen/${dokumen.id}/file`)
      .then((r) => r.json())
      .then((j) => setFileUrl(j.url ?? null))
      .catch(() => setFileUrl(null));
  }, [dokumen.id, dokumen.file_url]);

  const isPdf = (dokumen.file_name ?? "").toLowerCase().endsWith(".pdf");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">{dokumen.judul}</h2>
            <p className="text-xs text-zinc-500">
              {[dokumen.nomor_dokumen, dokumen.kategori].filter(Boolean).join(" • ")}
            </p>
          </div>
          <button onClick={onClose} className="rounded border px-2 py-1 text-sm">✕</button>
        </div>
        {dokumen.deskripsi && <p className="mt-3 text-sm">{dokumen.deskripsi}</p>}
        <div className="mt-3">
          {dokumen.file_url ? (
            fileUrl ? (
              isPdf ? (
                <embed src={fileUrl} type="application/pdf" className="h-[50vh] w-full rounded border" />
              ) : (
                <a href={fileUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-600 underline">
                  Buka / unduh file: {dokumen.file_name}
                </a>
              )
            ) : (
              <p className="text-sm text-zinc-500">Menyiapkan preview...</p>
            )
          ) : (
            <p className="text-sm text-zinc-500">Dokumen ini tidak memiliki file lampiran.</p>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <span className={`rounded-full px-2 py-1 text-xs ${readAt ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-800"}`}>
            {readAt ? `Sudah dibaca` : "Belum dibaca"}
          </span>
          {!readAt && (
            <button
              onClick={() => onTandaiBaca(dokumen.id)}
              className="rounded-lg bg-black px-4 py-2 text-sm text-white"
            >
              Tandai sudah dibaca
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
