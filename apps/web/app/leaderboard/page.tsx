import type { Metadata } from "next";
import Link from "next/link";
import { web } from "@nana/copy";
import { PageHeader, SiteFooter } from "@/components/Site";
import { getLeaderboard, type LeaderRow } from "@/lib/markets-api";

/** /leaderboard (PRD S2, READY.md §2.1): top 20 by Learn profit. Public, nicknames only. */
export const revalidate = 30;
export const metadata: Metadata = { title: "Leaderboard · Nana", description: web.leaderboard.sub };

const L = web.leaderboard;
const MEDAL: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

function Row({ r }: { r: LeaderRow }) {
  const tone = r.pnlText.startsWith("+") ? "text-learn" : r.pnlText.startsWith("-") ? "text-rose-200" : "text-fg-2";
  return (
    <li className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-4 py-3 sm:grid-cols-[3rem_1fr_12rem_7rem] sm:px-5">
      <span className="font-[family-name:var(--font-display)] text-xl tabular-nums text-fg-2">{MEDAL[r.rank] ?? r.rank}</span>
      <span className="min-w-0 truncate text-lg text-fg">{r.name}</span>
      <span className={`whitespace-nowrap text-right font-bold tabular-nums ${tone}`}>{r.pnlText}</span>
      <span className="col-span-3 text-sm tabular-nums text-fg-3 sm:col-span-1 sm:text-right">
        {r.wins}/{r.bets} {L.cols.bets}
      </span>
    </li>
  );
}

export default async function LeaderboardPage() {
  const r = await getLeaderboard();
  const data = typeof r === "string" ? null : r;
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={L.eyebrow} title={L.title} sub={L.sub}>
        <Link href="/connect" className="mt-6 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 font-bold text-black">
          {L.join} <span aria-hidden>→</span>
        </Link>
      </PageHeader>
      <section aria-label={L.title} className="card p-6 sm:p-9">
        {!data ? (
          <p className="text-lg text-fg-2">{web.approve.states.offline.d}</p>
        ) : data.rows.length ? (
          <>
            <div className="mb-3 hidden grid-cols-[3rem_1fr_12rem_7rem] gap-3 px-5 text-sm text-fg-3 sm:grid">
              <span>{L.cols.rank}</span>
              <span>{L.cols.name}</span>
              <span className="text-right">{L.cols.pnl}</span>
              <span className="text-right">{L.cols.record}</span>
            </div>
            <ol className="flex flex-col gap-2">
              {data.rows.map((x) => (
                <Row key={x.rank} r={x} />
              ))}
            </ol>
            <p className="mt-5 text-sm text-fg-3">{L.updated.replace("{time}", `${data.asOf.slice(11, 16)} UTC`)}</p>
          </>
        ) : (
          <p className="text-lg text-fg-2">{L.empty}</p>
        )}
      </section>
      <SiteFooter />
    </main>
  );
}
