/**
 * Ops: run devnet settlement once (what the keeper does every minute) and, with --user <uuid>, print that
 * user's "did I win?" results. Run: npx tsx --env-file=apps/server/.env scripts/settle-now.ts [--user <uuid>]
 */
const { buildDeps } = await import("../apps/server/src/deps.js");
const { settleDue } = await import("../apps/server/src/jobs/settle.js");
const { learnResults } = await import("../apps/server/src/services/learn.js");

const d = buildDeps();
let res = await settleDue(d, "devnet");
for (let i = 0; i < 6 && res.some((x) => x.status === "waiting"); i++) {
  await new Promise((r) => setTimeout(r, 20_000));
  res = await settleDue(d, "devnet");
}
console.log("settlement:", res);
const u = process.argv.indexOf("--user");
if (u > 0) for (const r of await learnResults(d, process.argv[u + 1]!, 3)) console.log(r.status, r.side, r.question, "paid", r.paid, "pnl", r.pnl, "evidence", r.evidence, "claim", r.claimSig);
process.exit(0);
