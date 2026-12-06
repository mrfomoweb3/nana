import "server-only";

/** Mirror of apps/server IntentSummary. All strings are final copy from the server. */
export type IntentSummary = {
  id: string;
  state: "pending" | "waiting" | "done" | "failed" | "expired" | "cancelled";
  mode: "learn" | "real";
  network: "mainnet" | "devnet";
  side: "yes" | "no";
  title: string;
  question: string;
  yesMeans: string;
  noMeans: string;
  rows: { label: string; value: string; strong?: boolean }[];
  message: string;
  expiresAt: string;
  closesAt: string;
  txSig: string | null;
  explorerUrl: string | null;
};

export type IntentLookup = { kind: "ok"; s: IntentSummary } | { kind: "notFound" } | { kind: "offline" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Always fresh: the approval page must show the stored intent as it is now. */
export async function getIntent(id: string): Promise<IntentLookup> {
  if (!UUID.test(id)) return { kind: "notFound" };
  const api = process.env.NANA_API_URL;
  if (!api) return { kind: "offline" };
  try {
    const r = await fetch(`${api}/api/intents/${id}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) return { kind: "notFound" };
    if (!r.ok) return { kind: "offline" };
    return { kind: "ok", s: (await r.json()) as IntentSummary };
  } catch {
    return { kind: "offline" };
  }
}
