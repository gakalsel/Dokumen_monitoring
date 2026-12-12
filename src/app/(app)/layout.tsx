import AppShell from "@/components/AppShell";

// Satu AppShell untuk semua halaman login (baca/monitoring/admin).
// Tanpa ini, tiap pindah halaman AppShell remount → fetch /me ulang →
// menu admin sempat hilang lalu muncul lagi (flicker).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
