"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Karyawan } from "@/types/db";
import {
  IconBarChart,
  IconChevronLeft,
  IconChevronRight,
  IconFileText,
  IconLogOut,
  IconMenu,
  IconShieldCheck,
  IconX,
} from "./Icons";

const NAV_ITEMS = [
  {
    href: "/baca",
    label: "Baca Dokumen",
    icon: IconFileText,
    adminOnly: false,
  },
  {
    href: "/monitoring",
    label: "Monitoring",
    icon: IconBarChart,
    adminOnly: true,
  },
  {
    href: "/admin/akses",
    label: "Kelola Akses",
    icon: IconShieldCheck,
    adminOnly: true,
  },
];

const SESSION_USER_KEY = "sirdok_user";

function readCachedUser(): Karyawan | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(SESSION_USER_KEY);
    return raw ? (JSON.parse(raw) as Karyawan) : null;
  } catch {
    return null;
  }
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // HARUS null saat render pertama: server (prerender) tidak punya
  // sessionStorage, jadi render pertama client wajib sama persis agar
  // tidak hydration mismatch (#418). Cache dibaca di useEffect di bawah
  // (sebelum /me selesai) sehingga praktis tanpa flicker.
  const [user, setUser] = useState<Karyawan | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    // Cache sesi dulu (tanpa tunggu jaringan), lalu validasi via /me.
    // Dibaca di microtask (bukan sinkron di body effect) agar render
    // pertama saat hydration tetap null — persis seperti prerender server —
    // sehingga tidak hydration mismatch (#418). Update ini menyatu dengan
    // render berikutnya sebelum paint, praktis tanpa flicker.
    Promise.resolve().then(() => {
      if (active) setUser(readCachedUser());
    });
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!active) return;
        if (j?.karyawan) {
          setUser(j.karyawan);
          try {
            window.sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(j.karyawan));
          } catch {}
        } else {
          setUser(null);
          try {
            window.sessionStorage.removeItem(SESSION_USER_KEY);
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      window.sessionStorage.removeItem(SESSION_USER_KEY);
    } catch {}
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

  // User umum hanya melihat Baca Dokumen; Monitoring + Kelola Akses khusus admin.
  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || user?.is_admin);

  return (
    <div className="flex min-h-screen bg-[#edf1fc]">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen bg-[#1e2a8a] text-white transition-all duration-200 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex h-16 items-center border-b border-white/10 px-4 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          <Link href="/baca" className="flex items-center gap-3 min-w-0 group">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-sm transition-transform group-hover:scale-105">
              <Image
                src="/company-logo.png"
                alt="Logo perusahaan"
                width={36}
                height={36}
                className="rounded-full"
                priority
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block text-sm font-bold tracking-tight text-white truncate">
                  SIRDOK
                </span>
                <span className="block text-[10px] font-medium text-blue-100/80 truncate">
                  Sistem Informasi Read Dokumen
                </span>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white cursor-pointer"
              title="Ciutkan sidebar"
              aria-label="Ciutkan sidebar"
            >
              <IconChevronLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-3">
            <button
              onClick={() => setCollapsed(false)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white cursor-pointer"
              title="Lebarkan sidebar"
              aria-label="Lebarkan sidebar"
            >
              <IconChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

          {/* Sidebar Navigation */}
        <nav className="flex-1 space-y-1.5 px-3 py-5">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-blue-200/60">
              Menu Utama
            </p>
          )}
          {visibleNav.map((item) => {
            const active = pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all ${
                  collapsed ? "justify-center px-2" : ""
                } ${
                  active
                    ? "bg-white text-blue-700 font-semibold shadow-md shadow-blue-950/25"
                    : "text-blue-100/85 font-medium hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon
                  className={`h-5 w-5 shrink-0 ${
                    active ? "text-blue-600" : "text-blue-200/80"
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

      </aside>

      {/* Main Content Column */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          {/* Mobile Brand (hidden on md+) */}
          <div className="flex items-center gap-2.5 md:hidden min-w-0">
            <Link href="/baca" className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full shadow-xs">
                <Image
                  src="/company-logo.png"
                  alt="Logo perusahaan"
                  width={32}
                  height={32}
                  priority
                />
              </div>
              <span className="text-sm font-bold tracking-tight text-slate-900 truncate">
                SIRDOK
              </span>
            </Link>
          </div>

          {/* Desktop Left Spacer / Context */}
          <div className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-500">
            <span>Portal Distribusi & Kepatuhan Dokumen</span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <IconMenu className="h-5 w-5" />
            </button>

            {user && (
              <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50/80 py-1 pl-1 pr-2.5 sm:pr-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200/70">
                  {initials}
                </div>
                <div className="hidden sm:block leading-tight">
                  <p className="text-xs font-semibold text-slate-800 max-w-[160px] truncate">
                    {user.nm_karyawan || `NRP ${user.nrp}`}
                  </p>
                  <p className="text-[10px] text-slate-500 max-w-[160px] truncate">
                    NRP {user.nrp}
                    {user.nm_dept ? ` • ${user.nm_dept}` : ""}
                    {user.is_admin ? " • Admin" : ""}
                  </p>
                </div>
              </div>
            )}

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-blue-600 hover:border-blue-200 disabled:opacity-50 cursor-pointer"
              title="Keluar dari akun"
            >
              <IconLogOut className="h-4 w-4" />
              <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="flex-1">{children}</div>
      </div>

      {/* Mobile Slide-Over Menu Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />

          {/* Drawer Panel */}
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-[#1e2a8a] text-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-sm">
                  <Image
                    src="/company-logo.png"
                    alt="Logo perusahaan"
                    width={36}
                    height={36}
                    className="rounded-full"
                  />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm font-bold tracking-tight text-white truncate">
                    SIRDOK
                  </span>
                  <span className="block text-[10px] font-medium text-blue-100/80 truncate">
                    Sistem Informasi Read Dokumen
                  </span>
                </div>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Tutup menu"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1.5 px-3 py-5">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-blue-200/60">
                Menu Utama
              </p>
              {visibleNav.map((item) => {
                const active = pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm transition-all ${
                      active
                        ? "bg-white text-blue-700 font-semibold shadow-md"
                        : "text-blue-100/90 font-medium hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 shrink-0 ${
                        active ? "text-blue-600" : "text-blue-200/80"
                      }`}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-white/10 p-4 space-y-3">
              {user && (
                <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-white truncate">
                    {user.nm_karyawan || `NRP ${user.nrp}`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-blue-100/80 truncate">
                    NRP {user.nrp}
                    {user.nm_dept ? ` • ${user.nm_dept}` : ""}
                  </p>
                </div>
              )}
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-50 cursor-pointer"
              >
                <IconLogOut className="h-4 w-4" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
