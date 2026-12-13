"use client";

import Swal from "sweetalert2";

/**
 * Helper SweetAlert standar SIRDOK:
 * - Dialog selalu di tengah layar.
 * - Auto-tutup pakai TIMER BAR yang menyusut (tanpa angka countdown).
 * - Tombol utama biru mengikuti tema.
 */

const BASE_BUTTONS = {
  confirmButtonColor: "#1d4ed8",
  cancelButtonColor: "#64748b",
};

/** Konfirmasi sebelum aksi penting (tanpa timer — user yang memutuskan). */
export async function confirmSwal(opts: {
  title: string;
  text: string;
  confirmText?: string;
  cancelText?: string;
}): Promise<boolean> {
  const res = await Swal.fire({
    title: opts.title,
    text: opts.text,
    icon: "question",
    showCancelButton: true,
    confirmButtonText: opts.confirmText ?? "Ya, lanjutkan",
    cancelButtonText: opts.cancelText ?? "Batal",
    reverseButtons: true,
    focusCancel: true,
    ...BASE_BUTTONS,
  });
  return res.isConfirmed;
}

/** Notifikasi sukses: tengah, auto-tutup + bar menyusut, tanpa angka. */
export function successSwal(title: string, text?: string, timerMs = 2200): Promise<void> {
  return Swal.fire({
    title,
    text,
    icon: "success",
    timer: timerMs,
    timerProgressBar: true,
    showConfirmButton: false,
    allowOutsideClick: false,
  }).then(() => undefined);
}

/** Notifikasi gagal: tengah, auto-tutup + bar menyusut, tanpa angka. */
export function errorSwal(title: string, text?: string, timerMs = 3500): Promise<void> {
  return Swal.fire({
    title,
    text,
    icon: "error",
    timer: timerMs,
    timerProgressBar: true,
    showConfirmButton: false,
  }).then(() => undefined);
}
