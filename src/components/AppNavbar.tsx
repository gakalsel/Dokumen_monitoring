"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Karyawan } from "@/types/db";
import { IconBarChart, IconFileText, IconLogOut } from "./Icons";

export default function AppNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<Karyawan | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j?.karyawan) setUser(j.karyawan);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const initials = (user?.nm_karyawan || user?.nrp || "U")
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5 sm:gap-6 min-w-0">
          <Link href="/baca" className="flex items-center gap-2.5 group shrink-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center overflow-hidden rounded-full shadow-sm transition-transform group-hover:scale-105">
              <Image
                src="/company-logo.png"
                alt="Logo perusahaan"
                width={36}
                height={36}
                priority
              />
            </div>
            <div className="hidden sm:block">
              <span className="block text-sm font-bold tracking-tight text-slate-900">
                SIRDOK
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Sistem Informasi Read Dokumen
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <Link
              href="/baca"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                pathname.startsWith("/baca")
                  ? "bg-white text-red-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <IconFileText className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Baca</span>
              <span className="hidden sm:inline">Baca Dokumen</span>
            </Link>
            <Link
              href="/monitoring"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                pathname.startsWith("/monitoring")
                  ? "bg-white text-red-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <IconBarChart className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span>Monitoring</span>
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user && (
            <div className="hidden md:flex items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50/80 py-1 pl-1.5 pr-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-red-50 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200/70">
                {initials}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-slate-800 max-w-[140px] truncate">
                  {user.nm_karyawan || `NRP ${user.nrp}`}
                </p>
                <p className="text-[10px] text-slate-500 max-w-[140px] truncate">
                  NRP {user.nrp}
                  {user.nm_dept ? ` • ${user.nm_dept}` : ""}
                </p>
              </div>
            </div>
          )}

          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-red-600 hover:border-red-200 disabled:opacity-50 cursor-pointer"
            title="Keluar dari akun"
          >
            <IconLogOut className="h-4 w-4" />
            <span className="hidden sm:inline">{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
