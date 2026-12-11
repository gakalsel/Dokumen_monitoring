"use client";

type Props = {
  /** Diameter dalam px. Default 40. */
  size?: number;
  /** Warna lingkaran. Default indigo-600. */
  className?: string;
  /** Teks kecil di bawah spinner. */
  label?: string;
};

/**
 * Spinner lingkaran berputar — murni animasi CSS `animate-spin` (transform
 * rotate) yang jalan di compositor thread GPU, tanpa JS per-frame dan tanpa
 * backdrop-blur, jadi tidak membebani rendering.
 */
export default function LoadingSpinner({ size = 40, className = "text-indigo-600", label }: Props) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-2.5"
      role="status"
      aria-live="polite"
      aria-label={label ?? "Memuat..."}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`animate-spin ${className}`}
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="3"
        />
        <path
          d="M22 12a10 10 0 0 0-10-10"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      {label && <p className="text-sm font-medium text-slate-500">{label}</p>}
    </div>
  );
}
