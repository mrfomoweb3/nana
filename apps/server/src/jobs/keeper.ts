/**
 * In-process keeper (PRD §8): every 5 minutes make sure the next hourly markets exist on devnet (and the old
 * daily ladders, if switched on) and sample live YES odds for open markets; every minute settle markets that
 * have closed. Idempotent — on restart it creates only what is missing and settles anything overdue. Never
 * overlaps itself.
 */
import type { Deps } from "../deps.js";
import { createHourlyMarkets } from "./hourly.js";
import { reconcileApprovedLearnIntents } from "./intents.js";
import { createDailyLadders } from "./ladders.js";
import { sampleOpenMarketOdds } from "./odds.js";
import { settleDue } from "./settle.js";

export function startKeeper(d: Deps): void {
  if (!d.env.KEEPER_ENABLED) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (d.env.LEARN_AUTHORITY_KEY) {
        try {
          const r = [...(await createHourlyMarkets(d, "devnet")), ...(d.env.DAILY_LADDERS ? await createDailyLadders(d, "devnet") : [])];
          const made = r.filter((x) => x.status === "created").map((x) => x.id);
          const failed = r.filter((x) => x.status === "failed").map((x) => `${x.id}: ${x.error}`);
          if (made.length || failed.length) d.log.info({ made, failed }, "keeper: devnet markets");
        } catch (err) {
          d.log.error({ err: String(err).slice(0, 300) }, "keeper markets tick failed");
        }
      }
      try {
        const odds = await sampleOpenMarketOdds(d, "devnet");
        if (odds.sampled || odds.skipped) d.log.debug(odds, "keeper: market odds sampled");
      } catch (err) {
        d.log.error({ err: String(err).slice(0, 300) }, "keeper odds sample failed");
      }
    } finally {
      running = false;
    }
  };
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), 5 * 60_000);

  // Settlement & BYO-wallet intent reconciliation every minute.
  let settling = false;
  setInterval(() => {
    if (settling) return;
    settling = true;
    void (async () => {
      try {
        const rec = await reconcileApprovedLearnIntents(d);
        const filled = rec.filter((x) => x.status === "filled").length;
        const failed = rec.filter((x) => x.status === "failed");
        if (filled || failed.length) d.log.info({ filled, failed: failed.map((x) => `${x.id}: ${x.note}`) }, "keeper: intents");
      } catch (err) {
        d.log.error({ err: String(err).slice(0, 300) }, "keeper intent reconcile failed");
      }
      try {
        const r = await settleDue(d, "devnet");
        const done = r.filter((x) => x.status === "resolved" || x.status === "synced").length;
        const bad = r.filter((x) => x.status === "failed");
        if (done || bad.length) d.log.info({ done, failed: bad.map((x) => `${x.id}: ${x.note}`) }, "keeper: settlement");
      } catch (err) {
        d.log.error({ err: String(err).slice(0, 300) }, "keeper settle failed");
      }
    })().finally(() => (settling = false));
  }, 60_000);
  d.log.info({ hourly: d.env.HOURLY_ASSETS, daily: d.env.DAILY_LADDERS }, "keeper started");
}
