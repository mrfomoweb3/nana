import "server-only";

/** Mirrors apps/server/src/api/markets.ts. Strings are final copy from the server. */
export type MarketCard = {
  id: string;
  question: string;
  asset: string | null;
  strike: number | null;
  yes: number | null;
  oddsText: string | null;
  status: "open" | "closed" | "proposed" | "resolved";
  outcome: "yes" | "no" | null;
  closesAt: string;
  closesText: string;
};
export type MarketDetail = MarketCard & {
  network: "devnet" | "mainnet";
  yesMeans: string;
  noMeans: string;
  rules: string;
  chain: { market: string; created: string | null; resolved: string | null };
  proof: { price: number; conf: number | null; publishTime: number; publishText: string; url: string | null; rawSha256: string | null } | null;
};

async function get<T>(path: string): Promise<T | "notFound" | "offline"> {
  const api = process.env.NANA_API_URL;
  if (!api) return "offline";
  try {
    const r = await fetch(`${api}${path}`, { next: { revalidate: 15 }, signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) return "notFound";
    if (!r.ok) return "offline";
    return (await r.json()) as T;
  } catch {
    return "offline";
  }
}

export const getMarkets = () => get<{ open: MarketCard[]; resolved: MarketCard[] }>("/api/markets");
export const getMarket = (id: string) => (/^[a-z0-9.-]{3,80}$/.test(id) ? get<MarketDetail>(`/api/markets/${id}`) : Promise.resolve("notFound" as const));
