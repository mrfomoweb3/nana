import type { Metadata } from "next";
import Link from "next/link";
import { web } from "@nana/copy";
import { PageHeader, SiteFooter } from "@/components/Site";
import { OddsChart } from "@/components/OddsChart";
import { getHistory, getMarket, type MarketDetail } from "@/lib/markets-api";

/** /m/[id] (PRD S1): one market — odds now, rules, and once settled the proof (Pyth price, publish time, transactions). */
export const revalidate = 15;
export const metadata: Metadata = { title: "Market · Nana" };

const t = web.market;
const usd = (x: number) => (x >= 1000 ? `$${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${x.toFixed(4)}`);

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="glass inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-fg">
      {children} <span aria-hidden>↗</span>
    </a>
  );
}

function Proof({ m }: { m: MarketDetail }) {
  const p = m.proof!;
  const rows: [string, string][] = [
    [t.rows.price, usd(p.price)],
    ...(p.conf !== null ? ([[t.rows.conf, usd(p.conf)]] as [string, string][]) : []),
    [t.rows.time, `${p.publishText} (${p.publishTime})`],
    ...(m.strike !== null ? ([[t.rows.line, usd(m.strike)]] as [string, string][]) : []),
  ];
  return (
    <section aria-labelledby="proof-h" className="card p-6 sm:p-9">
      <h2 id="proof-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{t.proof}</h2>
      <dl className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.02]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline justify-between gap-3 px-5 py-4">
            <dt className="text-fg-2">{k}</dt>
            <dd className="font-bold tabular-nums text-fg">{v}</dd>
          </div>
        ))}
        {p.rawSha256 ? (
          <div className="flex flex-col gap-1 px-5 py-4">
            <dt className="text-fg-2">{t.rows.raw}</dt>
            <dd className="break-all font-mono text-xs text-fg-3">{p.rawSha256}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        {p.url ? <Ext href={p.url}>{t.links.pyth}</Ext> : null}
        {m.chain.resolved ? <Ext href={m.chain.resolved}>{t.links.resolved}</Ext> : null}
      </div>
    </section>
  );
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, h] = await Promise.all([getMarket(id), getHistory(id)]);
  if (typeof r === "string") {
    return (
      <main className="flex w-full flex-col gap-2 py-2">
        <PageHeader eyebrow={t.eyebrow} title={r === "notFound" ? t.notFound : web.approve.states.offline.t} sub={r === "notFound" ? undefined : web.approve.states.offline.d}>
          <Link href="/markets" className="mt-6 inline-block font-bold underline underline-offset-4">
            {t.back}
          </Link>
        </PageHeader>
        <SiteFooter />
      </main>
    );
  }
  const m = r;
  const settled = m.status === "resolved" && m.outcome;
  const stopped = !settled && Date.parse(m.closesAt) - 5 * 60_000 <= Date.now();
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={`${t.eyebrow} · ${m.closesText}`} title={m.question}>
        <p className="mt-6 text-lg text-fg-2">
          {settled ? (
            <span className={`rounded-full border px-4 py-1.5 font-bold ${m.outcome === "yes" ? "border-learn/40 bg-learn/10 text-learn" : "border-rose-300/40 bg-rose-300/10 text-rose-200"}`}>
              {t.result.replace("{side}", m.outcome!.toUpperCase())}
            </span>
          ) : m.oddsText ? (
            <>
              {t.oddsNow} <strong className="text-fg">{m.oddsText}</strong> {t.forYes}
            </>
          ) : (
            t.noOdds
          )}
        </p>
      </PageHeader>

      {settled && m.proof ? <Proof m={m} /> : null}

      {typeof h !== "string" ? (
        <section aria-labelledby="odds-h" className="card p-6 sm:p-9">
          <h2 id="odds-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{t.chart.title}</h2>
          <p className="mt-2 text-fg-2">{t.chart.sub}</p>
          <OddsChart points={h.points} />
        </section>
      ) : null}

      <section aria-labelledby="rules-h" className="card p-6 sm:p-9">
        <h2 id="rules-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{t.rules}</h2>
        <p className="mt-4 max-w-3xl text-pretty text-lg leading-relaxed text-fg-2">{m.rules}</p>
        <h3 className="mt-8 text-lg font-bold text-fg">{t.settles}</h3>
        <p className="mt-2 max-w-3xl text-pretty leading-relaxed text-fg-2">{settled ? t.settlesText : stopped ? t.waiting : `${t.openNote} ${t.settlesText}`}</p>
        <p className="mt-4 max-w-3xl text-pretty text-sm leading-relaxed text-fg-3">{t.trust}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Ext href={m.chain.market}>{t.links.market}</Ext>
          {m.chain.created ? <Ext href={m.chain.created}>{t.links.created}</Ext> : null}
        </div>
        <Link href="/markets" className="mt-8 inline-block text-fg-2 underline underline-offset-4 hover:text-fg">
          ← {t.back}
        </Link>
      </section>
      <SiteFooter />
    </main>
  );
}
