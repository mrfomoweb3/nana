"use client";
/**
 * One person's Nana dashboard: demo money, positions, live markets, trading, history, real-money status.
 * Every number comes from /api/me/* (the same services the chat tools use); this page adds no AI text.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { money, web } from "@nana/copy";
import { WorldVerify } from "./WorldVerify";
import { authClient } from "@/lib/auth-client";
import { SiteNav } from "@/components/Site";

const D = web.dashboard;
const P = web.profile;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");

type Me = {
  nickname: string;
  type: "guest" | "adult" | "learner_child" | "admin";
  realReady: boolean;
  realAvailable: boolean;
  demo: { wallet: string; balance: string; balanceText: string; start: number };
  profile?: {
    synced: "email" | "code";
    email: string | null;
    memberSince: string;
    explorer: string;
    inPositionsText: string;
    openBets: number;
    stats: { bets: number; wins: number; pnl: string; pnlText: string; rank: number | null; players: number };
    human?: boolean;
    worldAvailable?: boolean;
  };
};
type Tab = "trade" | "positions" | "history" | "sync";
type Market = { id: string; question: string; asset: string | null; yes: number | null; closesText: string; yesMeans: string; noMeans: string };
type Position = { marketId: string; question: string; side: "yes" | "no"; shares: string; cost: string; value: string; costText: string; valueText: string; pnlText: string; pnlUp: boolean; closesText: string; status: "open" | "closed" | "won" | "lost" };
type Activity = { id: string; question: string | null; side: string; kind: "buy" | "sell" | "claim"; amountText: string; shares: string; explorer: string; at: string };
type Quote = { payText: string; feeText: string; ifRightText: string; mostLoseText: string; sharesOut: string };
type ApiError = { code?: string; message?: string };

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401) {
    window.location.href = "/login";
    throw new Error("signin");
  }
  const j = (await r.json().catch(() => ({}))) as T & ApiError;
  if (!r.ok) throw new Error((j as ApiError).message ?? D.offline);
  return j;
}

const btn = "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-50";
const white = `${btn} bg-white text-black hover:bg-white/90`;
const ghost = `${btn} glass text-fg hover:bg-white/[0.08]`;

function Stat({ k, v, tone }: { k: string; v: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-2xl border border-line bg-panel-2/60 px-5 py-4">
      <p className="text-sm text-fg-3">{k}</p>
      <p className={`mt-1 font-[family-name:var(--font-display)] text-2xl font-light tabular-nums ${tone === "up" ? "text-learn" : tone === "down" ? "text-[#f87171]" : "text-fg"}`}>{v}</p>
    </div>
  );
}

function Odds({ yes }: { yes: number | null }) {
  const pct = yes === null ? null : Math.round(yes * 100);
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div className="rounded-full bg-learn" style={{ width: `${pct ?? 0}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs tabular-nums text-fg-2">
        <span>YES {pct ?? "—"}%</span>
        <span>NO {pct === null ? "—" : 100 - pct}%</span>
      </div>
    </div>
  );
}

function TradePanel({ market, onDone }: { market: Market | null; onDone: () => void }) {
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("10");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [stage, setStage] = useState<"idle" | "quoting" | "placing" | "done">("idle");
  const [result, setResult] = useState<{ shares: string; explorer: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuote(null);
    setStage("idle");
    setResult(null);
    setError(null);
  }, [market?.id, side, amount]);

  if (!market) return <p className="text-fg-2">{D.trade.pick}</p>;
  const sideWord = side === "yes" ? D.trade.yes : D.trade.no;

  async function getQuote() {
    setError(null);
    setStage("quoting");
    try {
      setQuote(await api<Quote>("/me/quote", { marketId: market!.id, side, amountUsd: amount }));
      setStage("idle");
    } catch (e) {
      setError((e as Error).message);
      setStage("idle");
    }
  }
  async function buy() {
    setError(null);
    setStage("placing");
    try {
      const r = await api<{ shares: string; explorer: string }>("/me/buy", { marketId: market!.id, side, amountUsd: amount });
      setResult(r);
      setStage("done");
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setStage("idle");
    }
  }

  if (stage === "done" && result)
    return (
      <div role="status" className="flex flex-col gap-4">
        <p className="text-lg text-fg">{fill(D.trade.done, { shares: result.shares, side: sideWord })}</p>
        <div className="flex flex-wrap gap-2">
          <a href={result.explorer} target="_blank" rel="noreferrer" className={ghost}>
            {D.trade.view} ↗
          </a>
          <button type="button" className={white} onClick={() => setStage("idle")}>
            {D.trade.again}
          </button>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-lg leading-snug text-fg">{market.question}</p>
        <p className="mt-1 text-sm text-fg-3">{fill(D.markets.closes, { when: market.closesText })}</p>
      </div>
      <div>
        <p className="mb-2 text-sm text-fg-2">{D.trade.side}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={D.trade.side}>
          {(["yes", "no"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => setSide(s)}
              className={`min-h-12 rounded-2xl border text-lg font-bold transition-colors ${side === s ? (s === "yes" ? "border-learn bg-learn/15 text-learn" : "border-rose-300 bg-rose-300/15 text-rose-300") : "border-line-strong text-fg-2 hover:text-fg"}`}
            >
              {s === "yes" ? D.trade.yes : D.trade.no}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-fg-3">
          {side === "yes" ? `${web.approve.yesMeans} ${market.yesMeans}.` : `${web.approve.noMeans} ${market.noMeans}.`}
        </p>
      </div>
      <div>
        <p className="mb-2 text-sm text-fg-2">{D.trade.amount}</p>
        <div className="flex flex-wrap gap-2">
          {["5", "10", "20", "50"].map((a) => (
            <button key={a} type="button" onClick={() => setAmount(a)} className={`min-h-11 rounded-full border px-4 text-sm tabular-nums ${amount === a ? "border-white bg-white text-black" : "border-line-strong text-fg-2 hover:text-fg"}`}>
              {money(BigInt(a) * 1_000_000n, "learn")}
            </button>
          ))}
          <label className="flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm text-fg-2">
            {D.trade.custom}
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className="w-16 bg-transparent text-fg tabular-nums outline-none" aria-label={D.trade.custom} />
          </label>
        </div>
      </div>

      {quote ? (
        <dl className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.02] text-sm">
          {[
            [D.trade.rows.pay, quote.payText, true],
            [D.trade.rows.fee, quote.feeText, false],
            [D.trade.rows.mostLose, quote.mostLoseText, true],
            [D.trade.rows.ifRight, quote.ifRightText, false],
            [D.trade.rows.shares, quote.sharesOut, false],
          ].map(([k, v, strong]) => (
            <div key={k as string} className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-fg-2">{k}</dt>
              <dd className={`tabular-nums ${strong ? "font-bold text-fg" : "text-fg"}`}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {!quote ? (
        <button type="button" className={`${white} min-h-12 text-base`} disabled={stage !== "idle" || !amount} onClick={() => void getQuote()}>
          {stage === "quoting" ? D.trade.quoting : D.trade.quote}
        </button>
      ) : (
        <button type="button" className={`${white} min-h-12 text-base`} disabled={stage !== "idle"} onClick={() => void buy()}>
          {stage === "placing" ? D.trade.placing : fill(D.trade.confirm, { side: sideWord, amount: quote.payText })}
        </button>
      )}

      {error ? (
        <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/[0.07] p-4 text-amber-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-learn to-[#60a5fa] text-2xl font-bold text-black sm:size-20 sm:text-3xl">
      {[...name.trim()].slice(0, 2).join("").toUpperCase() || "N"}
    </span>
  );
}

function Nickname({ name, onSaved }: { name: string; onSaved: (n: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!editing)
    return (
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-fade font-[family-name:var(--font-display)] text-[clamp(2.2rem,5.5vw,3.6rem)] font-light leading-none tracking-[-0.04em]">{name}</h1>
        <button type="button" className="text-sm text-fg-2 underline underline-offset-4 hover:text-fg" onClick={() => { setValue(name); setEditing(true); }}>
          {P.edit}
        </button>
      </div>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        void api<{ nickname: string }>("/me/nickname", { nickname: value })
          .then((r) => { onSaved(r.nickname); setEditing(false); })
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <label htmlFor="nick" className="sr-only">{P.nicknameLabel}</label>
      <input id="nick" autoFocus maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} className="min-h-12 w-64 rounded-2xl border border-line-strong bg-white/[0.04] px-4 text-xl text-fg focus:border-white/40 focus:outline-none" />
      <button type="submit" className={white} disabled={busy || !value.trim()}>{P.save}</button>
      <button type="button" className={ghost} onClick={() => setEditing(false)}>{P.cancel}</button>
      {error ? <p role="alert" className="w-full text-sm text-amber-200">{error}</p> : null}
    </form>
  );
}

function CopyAddress({ address, explorer }: { address: string; explorer: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-white/[0.03] px-4 py-3">
      <span className="text-sm text-fg-3">{P.wallet}</span>
      <code className="min-w-0 break-all font-mono text-sm text-fg">{address}</code>
      <span className="flex gap-3 text-sm">
        <button type="button" className="text-fg-2 underline underline-offset-4 hover:text-fg" onClick={() => void navigator.clipboard.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
          {copied ? P.copied : P.copy}
        </button>
        <a href={explorer} target="_blank" rel="noreferrer" className="text-fg-2 underline underline-offset-4 hover:text-fg">Solscan ↗</a>
      </span>
    </div>
  );
}

function SyncPanel({ me }: { me: Me }) {
  const [code, setCode] = useState<{ code: string; expiresText: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prof = me.profile;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{P.syncTitle}</h2>
        <p className="mt-2 max-w-md leading-relaxed text-fg-2">{P.syncSub}</p>
        {prof?.synced === "email" && prof.email ? <p className="mt-4 text-fg">{fill(P.syncedEmail, { email: prof.email })}</p> : null}
        <ol className="mt-5 flex flex-col gap-3">
          {P.steps.map((t, i) => (
            <li key={t} className="flex gap-3 text-fg-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-line-strong text-xs tabular-nums">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <Link href="/connect" className={`${ghost} mt-5`}>{web.nav.connect} →</Link>
      </div>
      <div className="flex flex-col items-start justify-center gap-4 rounded-3xl border border-line bg-white/[0.02] p-6">
        {code ? (
          <>
            <p className="text-sm text-fg-3">{P.code}</p>
            <p className="font-mono text-5xl font-bold tracking-[0.15em] text-fg">{code.code}</p>
            <p className="text-sm text-fg-2">{fill(P.codeUntil, { time: code.expiresText })}</p>
          </>
        ) : (
          <p className="text-fg-2">{P.syncedCode}</p>
        )}
        <button
          type="button"
          className={white}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            void api<{ code: string; expiresText: string }>("/me/sync-code", {})
              .then(setCode)
              .catch((e: Error) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? P.gettingCode : P.getCode}
        </button>
        {error ? <p role="alert" className="text-sm text-amber-200">{error}</p> : null}
      </div>
    </div>
  );
}

export function Dashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [history, setHistory] = useState<Activity[]>([]);
  const [selected, setSelected] = useState<Market | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("trade");

  const load = useCallback(async () => {
    try {
      const [m, mk, p, h] = await Promise.all([api<Me>("/me"), api<Market[]>("/me/markets"), api<Position[]>("/me/positions"), api<Activity[]>("/me/activity")]);
      setMe(m);
      setMarkets(mk);
      setPositions(p);
      setHistory(h);
      setFailed(null);
    } catch (e) {
      if ((e as Error).message !== "signin") setFailed((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const totals = useMemo(() => {
    const value = positions.reduce((a, p) => a + BigInt(p.value), 0n);
    const cost = positions.reduce((a, p) => a + BigInt(p.cost), 0n);
    return { value, pnl: value - cost };
  }, [positions]);

  if (failed && !me)
    return (
      <main className="flex w-full flex-col gap-2 py-2">
        <section className="card p-8 text-fg-2" role="alert">{failed}</section>
      </main>
    );
  if (!me)
    return (
      <main className="flex w-full flex-col gap-2 py-2">
        <section className="card p-8 text-fg-2" aria-busy="true">{D.loading}</section>
      </main>
    );

  const start = BigInt(me.demo.start) * 1_000_000n;
  const canTopUp = BigInt(me.demo.balance) < start;

  const prof = me.profile;
  const st = prof?.stats;
  const tabs: [Tab, string][] = [
    ["trade", D.trade.title],
    ["positions", D.positions.title],
    ["history", D.activity.title],
    ["sync", P.syncTitle],
  ];

  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <section className="card relative isolate overflow-hidden px-5 pb-8 pt-6 sm:px-10">
        <div className="stars pointer-events-none absolute inset-0 -z-10 opacity-50" />
        <SiteNav />
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
          <div className="flex min-w-0 items-center gap-5">
            <Avatar name={me.nickname} />
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-learn/40 bg-learn/10 px-3 py-1 text-xs font-bold text-learn">{D.learnBadge}</span>
                <span className="inline-flex items-center rounded-full border border-line-strong px-3 py-1 text-xs text-fg-2">{P.badges[me.type] ?? me.type}</span>
                {prof?.human ? (
                  <span className="inline-flex items-center rounded-full border border-learn/40 bg-learn/10 px-3 py-1 text-xs font-bold text-learn">{P.human.badge}</span>
                ) : null}
              </div>
              <Nickname name={me.nickname} onSaved={(n) => setMe({ ...me, nickname: n })} />
              {prof ? <p className="mt-2 text-sm text-fg-3">{fill(P.since, { date: prof.memberSince.slice(0, 10) })}</p> : null}
              {prof && !prof.human && prof.worldAvailable ? (
                <div className="mt-3">
                  <WorldVerify onVerified={() => void load()} />
                </div>
              ) : null}
            </div>
          </div>
          <div className="text-right">
            <p className="text-sm text-fg-3">{D.balance}</p>
            <p className="font-[family-name:var(--font-display)] text-4xl font-light tabular-nums">{me.demo.balanceText}</p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {canTopUp ? (
                <button
                  type="button"
                  className={ghost}
                  disabled={busy === "topup"}
                  onClick={() => {
                    setBusy("topup");
                    void api<{ addedText: string }>("/me/topup", {})
                      .then((r) => setNote(fill(D.topUpDone, { amount: r.addedText })))
                      .catch((e: Error) => setNote(e.message))
                      .finally(() => {
                        setBusy(null);
                        void load();
                      });
                  }}
                >
                  {fill(D.topUp, { amount: money(start, "learn") })}
                </button>
              ) : null}
              <button type="button" className={ghost} onClick={() => void authClient.signOut().then(() => (window.location.href = "/"))}>
                {D.signOut}
              </button>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <CopyAddress address={me.demo.wallet} explorer={prof?.explorer ?? `https://solscan.io/account/${me.demo.wallet}?cluster=devnet`} />
        </div>
        {note ? <p role="status" className="mt-3 text-sm text-fg-2">{note}</p> : null}
      </section>

      <section aria-label="Totals" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat k={D.stats.positions} v={money(totals.value, "learn")} />
        <Stat k={D.stats.pnl} v={money(totals.pnl, "learn")} tone={totals.pnl > 0n ? "up" : totals.pnl < 0n ? "down" : undefined} />
        <Stat k={P.stats.record} v={st ? fill(P.record, { wins: String(st.wins), bets: String(st.bets) }) : "—"} />
        <Stat k={D.stats.total} v={st?.pnlText ?? "—"} tone={st?.pnlText.startsWith("+") ? "up" : st?.pnlText.startsWith("-") ? "down" : undefined} />
        <Stat k={P.stats.rank} v={st?.rank ? fill(P.rankOf, { rank: String(st.rank), players: String(st.players) }) : P.noRank} />
      </section>

      <nav aria-label="Dashboard" className="card sticky top-2 z-10 flex gap-1 overflow-x-auto p-1.5" role="tablist">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-11 shrink-0 rounded-full px-5 text-sm font-bold transition-colors ${tab === k ? "bg-white text-black" : "text-fg-2 hover:text-fg"}`}
          >
            {label}
            {k === "positions" && positions.length ? <span className="ml-1.5 tabular-nums opacity-60">{positions.length}</span> : null}
          </button>
        ))}
      </nav>

      {tab === "trade" ? (
      <div className="grid items-start gap-2 lg:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="mk-h" className="card p-5 sm:p-7">
          <h2 id="mk-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{D.markets.title}</h2>
          <p className="mt-1 text-sm text-fg-2">{D.markets.sub}</p>
          {!markets.length ? (
            <p className="mt-6 text-fg-2">{D.markets.empty}</p>
          ) : (
            <ul className="mt-5 flex flex-col gap-2">
              {markets.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(m)}
                    aria-pressed={selected?.id === m.id}
                    className={`w-full rounded-2xl border p-4 text-left transition-colors ${selected?.id === m.id ? "border-white/50 bg-white/[0.06]" : "border-line bg-panel-2/60 hover:border-line-strong"}`}
                  >
                    <p className="text-fg">{m.question}</p>
                    <div className="mt-3">
                      <Odds yes={m.yes} />
                    </div>
                    <p className="mt-2 text-xs text-fg-3">{fill(D.markets.closes, { when: m.closesText })}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-col gap-2 lg:sticky lg:top-20">
          <section aria-labelledby="tr-h" className="card p-5 sm:p-7">
            <h2 id="tr-h" className="mb-4 font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{D.trade.title}</h2>
            <TradePanel market={selected} onDone={() => void load()} />
          </section>
          <section aria-labelledby="rl-h" className="card p-5 sm:p-7">
            <h2 id="rl-h" className="font-[family-name:var(--font-display)] text-xl font-light">💵 {D.real.title}</h2>
            <p className="mt-2 leading-relaxed text-fg-2">
              {me.type === "learner_child" ? D.real.kids : !me.realAvailable ? D.real.off : me.realReady ? D.real.ready : D.real.setup}
            </p>
          </section>
        </div>
      </div>

      ) : null}

      {tab === "positions" ? (
        <section aria-labelledby="ps-h" className="card p-5 sm:p-7">
          <h2 id="ps-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{D.positions.title}</h2>
          {!positions.length ? (
            <p className="mt-4 text-fg-2">{D.positions.empty}</p>
          ) : (
            <ul className="mt-5 flex flex-col gap-2">
              {positions.map((p) => (
                <li key={`${p.marketId}-${p.side}`} className="rounded-2xl border border-line bg-panel-2/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-fg">{p.question}</p>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${p.side === "yes" ? "bg-learn/15 text-learn" : "bg-rose-300/15 text-rose-300"}`}>{p.side.toUpperCase()}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="text-fg-3">{D.trade.rows.shares}</p>
                      <p className="tabular-nums text-fg">{p.shares}</p>
                    </div>
                    <div>
                      <p className="text-fg-3">{D.positions.cost}</p>
                      <p className="tabular-nums text-fg">{p.costText}</p>
                    </div>
                    <div>
                      <p className="text-fg-3">{D.positions.value}</p>
                      <p className={`tabular-nums ${p.pnlUp ? "text-learn" : "text-[#f87171]"}`}>{p.valueText}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-fg-3">{p.status === "open" ? fill(D.markets.closes, { when: p.closesText }) : p.status === "won" ? D.positions.won : p.status === "lost" ? D.positions.lost : D.positions.closed}</p>
                    {p.status === "open" ? (
                      <button
                        type="button"
                        className={ghost}
                        disabled={busy === p.marketId + p.side}
                        onClick={() => {
                          setBusy(p.marketId + p.side);
                          void api<{ receivedText: string }>("/me/sell", { marketId: p.marketId, side: p.side, shares: "all" })
                            .then((r) => setNote(fill(D.positions.sold, { amount: r.receivedText })))
                            .catch((e: Error) => setNote(e.message))
                            .finally(() => {
                              setBusy(null);
                              void load();
                            });
                        }}
                      >
                        {busy === p.marketId + p.side ? D.positions.selling : D.positions.sell}
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {tab === "history" ? (
        <section aria-labelledby="hs-h" className="card p-5 sm:p-7">
          <h2 id="hs-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{D.activity.title}</h2>
          {!history.length ? (
            <p className="mt-4 text-fg-2">{D.activity.empty}</p>
          ) : (
            <ul className="mt-5 divide-y divide-line">
              {history.map((h) => (
                <li key={h.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm text-fg">
                      {h.kind === "claim" ? `${D.activity.claim} ${h.amountText} · ${h.shares} ${h.side.toUpperCase()}` : `${h.kind === "buy" ? D.activity.buy : D.activity.sell} ${h.shares} ${h.side.toUpperCase()} · ${h.amountText}`}
                    </p>
                    <p className="truncate text-xs text-fg-3">{h.question}</p>
                  </div>
                  <a href={h.explorer} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-fg-2 underline-offset-4 hover:text-fg hover:underline">
                    {new Date(h.at).toUTCString().slice(5, 22)} ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {tab === "sync" ? (
        <section className="card p-5 sm:p-7">
          <SyncPanel me={me} />
        </section>
      ) : null}

      <p className="px-4 py-4 text-center text-sm text-fg-3">
        <Link href="/connect" className="underline-offset-4 hover:underline">
          {web.nav.connect}
        </Link>
      </p>
    </main>
  );
}
