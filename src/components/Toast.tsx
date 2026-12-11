"use client";

import { IconAlertCircle, IconCheckCircle, IconX } from "./Icons";

export type ToastState = {
  type: "success" | "error";
  message: string;
} | null;

export default function Toast({
  toast,
  onClose,
}: {
  toast: ToastState;
  onClose: () => void;
}) {
  if (!toast) return null;

  const isSuccess = toast.type === "success";

  return (
    <div className="fixed bottom-5 right-5 z-50 animate-modal-in" role="status" aria-live="polite">
      <div
        className={`flex items-center gap-3 rounded-xl border px-4 py-3 shadow-lg ${
          isSuccess
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-red-200 bg-red-50 text-red-900"
        }`}
      >
        {isSuccess ? (
          <IconCheckCircle className="h-5 w-5 shrink-0 text-emerald-600" />
        ) : (
          <IconAlertCircle className="h-5 w-5 shrink-0 text-red-600" />
        )}
        <p className="text-sm font-medium">{toast.message}</p>
        <button
          onClick={onClose}
          className="ml-1 rounded-lg p-1 opacity-60 transition-opacity hover:opacity-100 cursor-pointer"
          aria-label="Tutup notifikasi"
        >
          <IconX className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
