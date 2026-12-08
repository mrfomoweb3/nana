import type { Metadata } from "next";
import QRCode from "qrcode";
import { banner, web } from "@nana/copy";
import { ApprovePanel } from "@/components/approve/ApprovePanel";
import { AutoRefresh, Countdown } from "@/components/approve/Live";
import { LearnConfirm } from "@/components/approve/LearnConfirm";
import { SiteNav } from "@/components/Site";
import { getIntent, type IntentSummary } from "@/lib/intent";

/**
 * /approve/[id] (§9): canonical summary from the stored intent, wallet connect, Approve, and the
 * Solana Pay QR for phone wallets. No AI text on this page.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Approve your trade · Nana",
  robots: { index: false, follow: false },
  // The intent id is the capability: never leak it to Solscan or anyone else via Referer.
  referrer: "no-referrer",
};

const a = web.approve;

/** Solana Pay transaction request link (§2.6). Plain URL, no query → no encoding needed. */
const payLink = (id: string) => `solana:${process.env.APP_URL ?? "http://localhost:8787"}/api/pay/${id}`;

function ModeChip({ s }: { s: IntentSummary }) {
  const real = s.mode === "real";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`inline-flex min-h-8 items-center rounded-full border px-3 text-sm font-bold ${real ? "border-real/40 bg-real/10 text-real" : "border-learn/40 bg-learn/10 text-learn"}`}>
        {banner(s.mode)}
      </span>
      <span className="text-sm text-fg-3">{a.network[s.network]}</span>
    </div>
  );
}

function Summary({ s }: { s: IntentSummary }) {
  return (
    <section aria-labelledby="sum-h" className="card p-6 sm:p-9">
      <ModeChip s={s} />
      <h1 id="sum-h" className="mt-6 font-[family-name:var(--font-display)] text-[clamp(2.4rem,6vw,3.6rem)] font-light leading-none tracking-[-0.03em]">
        <span className={s.side === "yes" ? "text-learn" : "text-rose-300"}>{s.title}</span>
      </h1>
      <p className="mt-3 text-pretty text-xl leading-snug text-fg">{s.question}</p>

      <dl className="mt-7 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
        {s.rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-4 px-5 py-4">
            <dt className="text-fg-2">{r.label}</dt>
            <dd className={`text-right tabular-nums ${r.strong ? "text-xl font-bold text-fg" : "text-fg"}`}>{r.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <p className="rounded-2xl border border-line bg-white/[0.02] p-4 leading-relaxed text-fg-2">
          <span className="font-bold text-learn">{a.yesMeans}</span> {s.yesMeans}.
        </p>
        <p className="rounded-2xl border border-line bg-white/[0.02] p-4 leading-relaxed text-fg-2">
          <span className="font-bold text-rose-300">{a.noMeans}</span> {s.noMeans}.
        </p>
      </div>
    </section>
  );
}

function Trust({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-3 text-sm leading-relaxed text-fg-2">
      {lines.map((t) => (
        <li key={t} className="flex gap-3">
          <span aria-hidden className="mt-0.5 text-fg">✓</span>
          {t}
        </li>
      ))}
    </ul>
  );
}

async function Qr({ id }: { id: string }) {
  const svg = await QRCode.toString(payLink(id), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border border-line bg-white/[0.02] p-6 text-center sm:flex-row sm:text-left">
      <div className="size-40 shrink-0 overflow-hidden rounded-2xl bg-white p-2" role="img" aria-label={a.qrTitle} dangerouslySetInnerHTML={{ __html: svg }} />
      <div>
        <p className="text-lg font-medium text-fg">{a.qrTitle}</p>
        <p className="mt-2 leading-relaxed text-fg-2">{a.qrHint}</p>
      </div>
    </div>
  );
}

const ICON: Record<Exclude<IntentSummary["state"], "pending">, { glyph: string; tone: string }> = {
  waiting: { glyph: "", tone: "border-white/20" },
  done: { glyph: "✓", tone: "border-learn/50 bg-learn/10 text-learn" },
  failed: { glyph: "!", tone: "border-amber-300/50 bg-amber-300/10 text-amber-200" },
  expired: { glyph: "⏱", tone: "border-white/20 text-fg-2" },
  cancelled: { glyph: "×", tone: "border-white/20 text-fg-2" },
};

const hhmm = (iso: string) => `${iso.slice(11, 16)} UTC`;

function StateCard({ state, s }: { state: keyof typeof ICON | "notFound" | "offline"; s?: IntentSummary }) {
  // Learn bets: "Ask Nana 'did I win?' after 15:00 UTC" (PRD §9).
  const learnCopy = s?.network === "devnet" && (state === "done" || state === "failed") ? { t: a.learn[state].t, d: a.learn[state].d.replace("{time}", hhmm(s.closesAt)) } : null;
  const copy = learnCopy ?? a.states[state === "waiting" ? "waiting" : state];
  const icon = state === "notFound" || state === "offline" ? { glyph: "?", tone: "border-white/20 text-fg-2" } : ICON[state];
  return (
    <div className="flex flex-col items-start gap-5" role={state === "failed" || state === "offline" ? "alert" : "status"}>
      <span className={`grid size-14 place-items-center rounded-full border text-2xl ${icon.tone}`} aria-hidden>
        {state === "waiting" ? <span className="size-6 animate-spin rounded-full border-2 border-white/25 border-t-white" /> : icon.glyph}
      </span>
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight text-fg">{copy.t}</h2>
        <p className="mt-2 max-w-md text-lg leading-relaxed text-fg-2">{copy.d}</p>
      </div>
      {s?.explorerUrl ? (
        <a href={s.explorerUrl} target="_blank" rel="noreferrer noopener" className="glass inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold text-fg">
          {a.viewTx} <span aria-hidden>↗</span>
        </a>
      ) : null}
      {state === "waiting" ? <AutoRefresh /> : null}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <div className="card relative isolate overflow-hidden px-5 py-6 sm:px-10">
        <div className="stars pointer-events-none absolute inset-0 -z-10 opacity-50" />
        <SiteNav />
        <p className="mt-8 text-center text-sm text-fg-2">
          <span aria-hidden>✦</span> {a.eyebrow}
        </p>
      </div>
      {children}
    </main>
  );
}

export default async function ApprovePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getIntent(id);

  if (r.kind !== "ok") {
    return (
      <Shell>
        <section className="card mx-auto w-full max-w-2xl p-6 sm:p-10">
          <StateCard state={r.kind} />
        </section>
      </Shell>
    );
  }

  const s = r.s;
  return (
    <Shell>
      <div className="grid items-start gap-2 lg:grid-cols-[1.15fr_1fr]">
        <Summary s={s} />
        <section aria-label={a.title} className="card flex flex-col gap-6 p-6 sm:p-9">
          {s.state === "pending" ? (
            <>
              <div>
                <h2 className="text-fade font-[family-name:var(--font-display)] text-[clamp(2rem,4vw,2.8rem)] font-light leading-none tracking-[-0.03em]">{a.title}</h2>
                <div className="mt-3">
                  <Countdown expiresAt={s.expiresAt} template={a.expiresIn} />
                </div>
              </div>
              {s.network === "devnet" ? (
                <>
                  <LearnConfirm id={s.id} />
                  <details className="group rounded-2xl border border-line bg-white/[0.02] p-4 open:pb-5">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-bold text-fg">
                      <span>
                        <span className="block text-sm font-normal text-fg-3">{a.byo.or}</span>
                        {a.byo.title}
                      </span>
                      <span aria-hidden className="text-fg-2 transition-transform group-open:rotate-45">+</span>
                    </summary>
                    <p className="mb-4 mt-3 text-sm leading-relaxed text-fg-2">{a.byo.hint}</p>
                    <ApprovePanel id={s.id} network="devnet" mode="learn" />
                  </details>
                  <Trust lines={a.learn.trust} />
                </>
              ) : (
                <>
                  <ApprovePanel id={s.id} network={s.network} />
                  <Qr id={s.id} />
                  <Trust lines={a.trust} />
                </>
              )}
            </>
          ) : (
            <StateCard state={s.state} s={s} />
          )}
        </section>
      </div>
    </Shell>
  );
}
