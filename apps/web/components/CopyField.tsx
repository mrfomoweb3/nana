"use client";
import { useState } from "react";

/** Read-only value with a large copy button (≥ 44 px tap target). */
export function CopyField({ value, label, copy, copied }: { value: string; label: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="glass flex min-h-14 items-center gap-2 rounded-2xl p-1.5 pl-4">
      <code aria-label={label} className="min-w-0 flex-1 truncate font-mono text-[15px] text-fg">
        {value}
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          });
        }}
        className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-white px-4 text-sm font-bold text-black transition-transform active:scale-[0.98]"
      >
        <span aria-live="polite">{done ? copied : copy}</span>
      </button>
    </div>
  );
}
