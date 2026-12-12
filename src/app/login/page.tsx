"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  IconAlertCircle,
} from "@/components/Icons";
import LoadingSpinner from "@/components/LoadingSpinner";

export default function LoginPage() {
  const [nrp, setNrp] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const clean = nrp.trim();
    if (!clean) {
      setError("NRP wajib diisi");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nrp: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Login gagal");
        return;
      }
      // Simpan profil ke cache sesi agar sidebar langsung tampil benar
      // tanpa menunggu fetch /me (mencegah flicker menu).
      try {
        if (json.karyawan) {
          window.sessionStorage.setItem("sirdok_user", JSON.stringify(json.karyawan));
        }
      } catch {}
      router.push("/baca");
      router.refresh();
    } catch {
      setError("Tidak bisa terhubung ke server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#edf1fc] px-4 py-12">
      {/* Subtle decorative background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-100/60 via-slate-50 to-slate-100"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl"
      />

      <div className="relative w-full max-w-md animate-modal-in">
        {/* Brand header */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-white shadow-lg shadow-blue-600/20 ring-4 ring-white">
            <Image
              src="/company-logo.png"
              alt="Logo perusahaan"
              width={64}
              height={64}
              className="rounded-full"
              priority
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            SIRDOK
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Sistem Informasi Read Dokumen — portal distribusi & kepatuhan baca
          </p>
        </div>

        {/* Login card */}
        <form
          onSubmit={submit}
          className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-xl shadow-slate-200/50"
        >
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Masuk ke Akun Anda
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Gunakan Nomor Registrasi Pokok (NRP) karyawan untuk melanjutkan.
            </p>
          </div>

          <div>
            <label
              htmlFor="nrp-input"
              className="block text-sm font-medium text-slate-700"
            >
              NRP Karyawan
            </label>
            <input
              id="nrp-input"
              value={nrp}
              onChange={(e) => {
                setNrp(e.target.value);
                if (error) setError("");
              }}
              placeholder="Contoh: 1003"
              autoFocus
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
              inputMode="numeric"
            />
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              <IconAlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <>
                <LoadingSpinner size={16} className="text-white" />
                <span>Memeriksa NRP...</span>
              </>
            ) : (
              <span>Masuk ke Portal</span>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          Hubungi admin HR/HSE apabila NRP Anda belum terdaftar di sistem.
        </p>
      </div>
    </div>
  );
}
