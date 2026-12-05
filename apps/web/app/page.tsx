import { web } from "@nana/copy";
import { Hero } from "@/components/Hero";
import { LiveSection } from "@/components/LiveChart";
import { SiteFooter } from "@/components/Site";
import { Board, BrainDeep, Compare, Eyebrow, Faq, H2, SafetyDeep, Stack } from "@/components/More";
import { Everyone, Features, HowItWorks, PmAmm, StatsStrip, type Stats } from "@/components/Sections";
import { getBoard } from "@/lib/board";
import { getLiveData } from "@/lib/market-data";

// Live data is cached in lib/* (unstable_cache); render on request so builds never wait on RPC.
export const dynamic = "force-dynamic";

/** Live traction numbers from the API (§15). Shows "—" when the API is unreachable; never invents numbers. */
async function getStats(): Promise<Stats> {
  const empty: Stats = { markets: null, trades: null, learners: null, volumeUsd: null };
  const api = process.env.NANA_API_URL;
  if (!api) return empty;
  try {
    const r = await fetch(`${api}/api/stats`, { next: { revalidate: 30 } });
    if (!r.ok) return empty;
    return { ...empty, ...((await r.json()) as Partial<Stats>) };
  } catch {
    return empty;
  }
}

export default async function Home() {
  const [stats, live, board] = await Promise.all([getStats(), getLiveData(), getBoard()]);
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
      <Features />
      <Board markets={board} />
      <PmAmm />
      <Compare />
      <SafetyDeep />
      <Faq />
      <Stack />

      <SiteFooter />
    </main>
  );
}
