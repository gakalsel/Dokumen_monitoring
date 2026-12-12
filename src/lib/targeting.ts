/**
 * Ketahanan skema: kolom `target_perusahaan` mungkin belum ada di database
 * (migrasi SQL belum dijalankan). Semua query yang menyentuhnya harus lewat
 * helper ini agar fallback otomatis ke kolom lama tanpa error 500.
 *
 * Hasil pengecekan di-cache per instance server (serverless hangat).
 */
let hasTargetPerusahaan: boolean | null = null;

export function isMissingColumnError(
  error: { message?: string } | null,
  col: string
): boolean {
  const msg = String(error?.message ?? "").toLowerCase();
  return msg.includes("does not exist") && msg.includes(col.toLowerCase());
}

export function stripTargetPerusahaan(cols: string): string {
  return cols
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "" && s !== "target_perusahaan")
    .join(", ");
}

type SelectResult<T> = {
  data: T | null;
  error: { message?: string } | null;
};

/**
 * Jalankan query select dokumen; kalau server menolak karena
 * `target_perusahaan` belum ada, ulangi otomatis tanpa kolom itu.
 * `run` menerima daftar kolom dan HARUS mengembalikan Promise
 * (bungkus dengan `async`, mis. `async (c) => await supabase...`).
 */
export async function selectDocuments<T>(
  cols: string,
  run: (cols: string) => Promise<SelectResult<T>>
): Promise<SelectResult<T>> {
  const attemptCols =
    hasTargetPerusahaan === false ? stripTargetPerusahaan(cols) : cols;
  const first = await run(attemptCols);
  if (
    first.error &&
    isMissingColumnError(first.error, "target_perusahaan")
  ) {
    hasTargetPerusahaan = false;
    return run(stripTargetPerusahaan(cols));
  }
  if (!first.error) hasTargetPerusahaan = true;
  return first;
}
