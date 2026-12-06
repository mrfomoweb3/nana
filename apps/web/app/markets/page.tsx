import type { Metadata } from "next";
import Link from "next/link";
import { web } from "@nana/copy";
import { PageHeader, SiteFooter } from "@/components/Site";
import { getMarkets, type MarketCard } from "@/lib/markets-api";

export const metadata: Metadata = { title: "Hourly price markets · Nana", description: web.markets.sub };
export const revalidate = 15;

const m = web.markets;
const pct = (p: number) => `${Math.round(p * 100)}%`;

function Row({ x }: { x: MarketCard }) {
  return (
    <li>
      <Link href={`/m/${x.id}`} className="glass flex min-h-16 flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 transition-colors hover:bg-white/[0.07]">
        <span className="min-w-0 flex-1 text-pretty text-lg text-fg">{x.question}</span>
        <span className="flex items-center gap-4 text-sm tabular-nums">
          {x.status === "resolved" && x.outcome ? (
            <span className={`rounded-full border px-3 py-1 font-bold ${x.outcome === "yes" ? "border-learn/40 bg-learn/10 text-learn" : "border-rose-300/40 bg-rose-300/10 text-rose-200"}`}>
              {m.won.replace("{side}", x.outcome.toUpperCase())}
            </span>
          ) : x.yes !== null ? (
            <span className="font-bold text-fg">
              {m.yes} {pct(x.yes)}
            </span>
          ) : null}
          <span className="text-fg-3">{m.closes.replace("{when}", x.closesText)}</span>
        </span>
      </Link>
    </li>
  );
}

export default async function MarketsPage() {
  const r = await getMarkets();
  const data = typeof r === "string" ? null : r;
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={m.eyebrow} title={m.title} sub={m.sub}>
        <p className="mt-6 text-fg-2">
          {m.howToBet}{" "}
          <Link href="/connect" className="font-bold text-fg underline underline-offset-4">
            {m.addNana}
          </Link>
        </p>
      </PageHeader>
      {!data ? (
        <section className="card p-6 sm:p-9">
          <p className="text-lg text-fg-2">{web.approve.states.offline.d}</p>
        </section>
      ) : (
        <>
          <section aria-labelledby="open-h" className="card p-6 sm:p-9">
            <h2 id="open-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{m.open}</h2>
            {data.open.length ? <ul className="mt-5 flex flex-col gap-2">{data.open.map((x) => <Row key={x.id} x={x} />)}</ul> : <p className="mt-4 text-fg-2">{m.openEmpty}</p>}
          </section>
          <section aria-labelledby="done-h" className="card p-6 sm:p-9">
            <h2 id="done-h" className="font-[family-name:var(--font-display)] text-3xl font-light tracking-tight">{m.settled}</h2>
            {data.resolved.length ? <ul className="mt-5 flex flex-col gap-2">{data.resolved.map((x) => <Row key={x.id} x={x} />)}</ul> : <p className="mt-4 text-fg-2">{m.settledEmpty}</p>}
          </section>
        </>
      )}
      <SiteFooter />
    </main>
  );
}
