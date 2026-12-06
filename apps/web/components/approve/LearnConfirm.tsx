"use client";
/**
 * Confirm a Learn bet (/t/:id, PRD M3). Re-quotes on load and again on confirm (server side). If the shares
 * dropped more than 2% from what this page showed, nothing is placed: the new numbers are shown for a second tap.
 * The bet is placed from the person's Nana practice wallet; the page never builds or edits a transaction.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { web } from "@nana/copy";

const a = web.approve;
type Row = { label: string; value: string; strong?: boolean };
type Quote = { sharesOut: string; rows: Row[]; moved?: boolean };

export function LearnConfirm({ id }: { id: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apply = (q: Quote, wasMoved: boolean) => {
    setRows(q.rows);
    setSeen(q.sharesOut);
    setMoved(wasMoved);
  };

  const fail = (body: { code?: string; message?: string }) => {
    setError(body.message ?? a.states.offline.d);
    if (body.code === "INTENT_EXPIRED" || body.code === "INTENT_USED" || body.code === "NOT_FOUND" || body.code === "MARKET_EXPIRED") router.refresh();
  };

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch(`/api/t/${id}/quote`, { method: "POST" });
        const body = (await r.json().catch(() => ({}))) as Quote & { code?: string; message?: string };
        if (!live) return;
        if (r.ok) apply(body, Boolean(body.moved));
        else fail(body);
      } catch {
        if (live) setError(a.states.offline.d);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page load
  }, [id]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/t/${id}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(seen ? { seenShares: seen } : {}) });
      const body = (await r.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string; quote?: Quote };
      if (r.ok && body.ok) return void router.refresh();
      if (body.code === "PRICE_MOVED" && body.quote) return void apply(body.quote, true);
      fail(body);
    } catch {
      setError(a.states.offline.d);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-2xl border border-learn/30 bg-learn/[0.07] p-4 leading-relaxed text-fg-2">{a.learn.wallet}</p>

      <div aria-live="polite">
        {rows ? (
          <>
            <p className={`mb-2 text-sm ${moved ? "font-bold text-amber-200" : "text-fg-3"}`}>{moved ? a.learn.moved : a.learn.fresh}</p>
            <dl className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.02]">
              {rows.map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="text-fg-2">{r.label}</dt>
                  <dd className={`text-right tabular-nums ${r.strong ? "font-bold text-fg" : "text-fg"}`}>{r.value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : !error ? (
          <p className="flex items-center gap-2 text-fg-2">
            <span className="size-4 animate-spin rounded-full border-2 border-white/25 border-t-white" aria-hidden />
            {a.learn.checking}
          </p>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => void confirm()}
        disabled={busy || !rows}
        aria-busy={busy}
        className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-white px-6 text-lg font-bold text-black transition-transform active:scale-[0.99] disabled:opacity-70"
      >
        {busy && rows ? <span className="size-4 animate-spin rounded-full border-2 border-black/30 border-t-black" aria-hidden /> : null}
        {busy && rows ? a.learn.confirming : a.learn.confirm}
      </button>

      {error ? (
        <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/[0.07] p-4 leading-relaxed text-amber-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}
