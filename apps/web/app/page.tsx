import { web } from "@nana/copy";
import { Hero } from "@/components/Hero";
import { LiveSection } from "@/components/LiveChart";
import { SiteFooter } from "@/components/Site";
import { Board, BrainDeep, Compare, Eyebrow, Faq, H2, SafetyDeep, Stack } from "@/components/More";
import { Everyone, Features, HowItWorks, PmAmm, StatsStrip, type Stats } from "@/components/Sections";
import { getLeaderboard, getMarkets } from "@/lib/markets-api";
import { getLiveData } from "@/lib/market-data";

// Live data is cached in lib/* (unstable_cache); render on request so builds never wait on RPC.
export const dynamic = "force-dynamic";

export default async function Home() {
  const [live, mk, lb] = await Promise.all([getLiveData(), getMarkets(), getLeaderboard()]);
  const markets = typeof mk === "string" ? null : mk;
  const leaders = typeof lb === "string" ? null : lb.rows;
  // Live numbers from the public API (§15). "—" when it can't be reached; never invented.
  const stats: Stats = {
    open: markets?.open.length ?? null,
    settled: markets?.resolved.length ?? null,
    players: leaders?.length ?? null,
    bets: leaders ? leaders.reduce((n, r) => n + r.bets, 0) : null,
  };
  const sol = live?.assets.find((a) => a.asset === "SOL");
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <Hero />
      <StatsStrip s={stats} />

      <section id="live" className="card px-4 py-12 sm:px-10">
        <Eyebrow>{web.live.eyebrow}</Eyebrow>
        <H2>{web.live.title}</H2>
        <p className="mb-8 mt-4 max-w-2xl text-lg leading-relaxed text-fg-2">{web.live.sub}</p>
        {live ? <LiveSection data={live} /> : <p className="text-fg-2">{web.live.unavailable}</p>}
      </section>

      <HowItWorks />
      <BrainDeep candles={sol?.candles ?? null} rsiValues={sol?.rsi.map((p) => p.value) ?? null} />
      <Everyone />
      <Features leaders={leaders} />
      <Board markets={markets?.open ?? null} />
      <PmAmm />
      <Compare />
      <SafetyDeep />
      <Faq />
      <Stack />

      <SiteFooter />
    </main>
  );
}
