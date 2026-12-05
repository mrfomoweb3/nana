/**
 * In-process keeper (until it moves to its own service): every 10 minutes make sure the next daily
 * ladders exist on devnet (Learn). Idempotent — creates only what is missing. Mainnet ladders join
 * once REAL_AUTHORITY_KEY is funded (Phase 5). Never overlaps itself.
 */
import type { Deps } from "../deps.js";
import { createDailyLadders } from "./ladders.js";
import { settleDue } from "./settle.js";

export function startKeeper(d: Deps): void {
  if (!d.env.KEEPER_ENABLED) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (d.env.LEARN_AUTHORITY_KEY) {
        const r = await createDailyLadders(d, "devnet");
        const made = r.filter((x) => x.status === "created").length;
        const failed = r.filter((x) => x.status === "failed").length;
        if (made || failed) d.log.info({ made, failed }, "keeper: devnet ladders");
      }
    } catch (err) {
      d.log.error({ err: String(err).slice(0, 300) }, "keeper tick failed");
    } finally {
      running = false;
    }
  };
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), 10 * 60_000);

  // Settlement checks every minute, so markets resolve within ~2 minutes of close.
  let settling = false;
  setInterval(() => {
    if (settling) return;
    settling = true;
    void settleDue(d, "devnet")
      .then((r) => {
        const done = r.filter((x) => x.status === "resolved" || x.status === "synced").length;
        const bad = r.filter((x) => x.status === "failed");
        if (done || bad.length) d.log.info({ done, failed: bad.map((x) => `${x.id}: ${x.note}`) }, "keeper: settlement");
      })
      .catch((err: unknown) => d.log.error({ err: String(err).slice(0, 300) }, "keeper settle failed"))
      .finally(() => (settling = false));
  }, 60_000);
  d.log.info("keeper started");
}
