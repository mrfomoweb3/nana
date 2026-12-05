"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** "This link works for 9:41 more." Re-renders the page from the server when it runs out. */
export function Countdown({ expiresAt, template }: { expiresAt: string; template: string }) {
  const router = useRouter();
  const end = new Date(expiresAt).getTime();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const l = end - Date.now();
      setLeft(l);
      if (l <= 0) router.refresh();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [end, router]);
  if (left === null) return null;
  const [before, after] = template.split("{time}");
  return (
    <p className="text-sm text-fg-2">
      {before}
      <span className="font-mono tabular-nums text-fg">{fmt(left)}</span>
      {after}
    </p>
  );
}

/** While Solana confirms, ask the server again every few seconds (it checks the chain). */
export function AutoRefresh({ everyMs = 4000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [everyMs, router]);
  return null;
}
