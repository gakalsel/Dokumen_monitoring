"use client";

import { useEffect, useRef, useState } from "react";
import { IconCheckCircle, IconChevronDown, IconSearch } from "./Icons";

type Option = { value: string; label: string; hint?: string };

/**
 * Dropdown multi-pilih yang rapi: tombol ringkas + panel dengan pencarian
 * dan checkbox. Menutup saat klik di luar atau tekan Escape.
 */
export default function MultiSelectDropdown({
  id,
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
}: {
  id: string;
  label: string;
  placeholder: string;
  options: Option[];
  selected: string[];
  onChange: (next: string[]) => void;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  const query = q.trim().toLowerCase();
  const shown = query
    ? options.filter(
        (o) =>
          o.value.toLowerCase().includes(query) ||
          o.label.toLowerCase().includes(query)
      )
    : options;

  function toggle(v: string) {
    onChange(
      selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]
    );
  }

  const summary =
    selected.length === 0
      ? placeholder
      : selected.length <= 3
        ? selected.join(", ")
        : `${selected.length} dipilih`;

  return (
    <div ref={boxRef} className="relative">
      <span id={`${id}-label`} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
        {label}{" "}
        <span className="normal-case font-normal text-slate-400">(kosongkan = semua)</span>
      </span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label`}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-slate-50/50 px-3.5 py-2.5 text-sm text-left transition-all outline-none focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10 ${
          selected.length > 0
            ? "border-blue-300 text-slate-900"
            : "border-slate-300 text-slate-400"
        }`}
      >
        <span className="truncate">{loading ? "Memuat..." : summary}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {selected.length > 0 && (
            <span className="rounded-full bg-blue-600 px-1.5 text-[10px] font-bold text-white">
              {selected.length}
            </span>
          )}
          <IconChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl animate-modal-in">
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari..."
                autoFocus
                className="w-full rounded-lg bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>
          <ul role="listbox" aria-multiselectable className="max-h-52 overflow-y-auto p-1.5">
            {shown.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-slate-400">
                {loading ? "Memuat..." : "Tidak ada yang cocok."}
              </li>
            )}
            {shown.map((o) => {
              const on = selected.includes(o.value);
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => toggle(o.value)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer ${
                      on ? "bg-blue-50 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border ${
                        on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-transparent"
                      }`}
                    >
                      <IconCheckCircle className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.hint !== undefined && (
                      <span className="shrink-0 text-[11px] text-slate-400">{o.hint}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {selected.length > 0 && (
            <div className="border-t border-slate-100 p-1.5">
              <button
                type="button"
                onClick={() => onChange([])}
                className="w-full rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 cursor-pointer"
              >
                Reset pilihan
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
