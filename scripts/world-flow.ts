/**
 * World ID "one human, one profile", against a real Postgres (World's verify reply is faked; no keys needed):
 * a verified person is marked human, re-verifying is fine, the same World ID can't back a second profile,
 * and a profile can't swap to a different World ID.
 * Run: DATABASE_URL=postgres://localhost:5432/nana_dev npx tsx scripts/world-flow.ts
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createDb, eq, inArray, users } from "@nana/db";
import { signalHash as hashSignal, verifyWorld } from "../apps/server/src/services/world.js";
import type { Deps } from "../apps/server/src/deps.js";

let failures = 0;
const check = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
};
const { db, client } = createDb(process.env.DATABASE_URL!, { max: 2 });
const env = { WORLD_APP_ID: "app_flow", WORLD_RP_ID: "rp_flow", WORLD_RP_SIGNING_KEY: randomBytes(32).toString("hex"), WORLD_ACTION: `flow-${randomUUID()}`, WORLD_ENV: "staging" } as unknown as Deps["env"];
const d = { env, db, now: () => new Date(), log: { warn: () => undefined } } as unknown as Deps;
let sent: { url: string; body: Record<string, unknown> } | null = null;
const worldSaysYes = (async (url: string, init: RequestInit) => {
  sent = { url, body: JSON.parse(String(init.body)) };
  return new Response(JSON.stringify({ success: true, environment: "staging" }), { status: 200 });
}) as unknown as typeof fetch;
const proof = (userId: string, nullifier: string) => ({
  protocol_version: "4.0", nonce: "0x01", action: env.WORLD_ACTION, environment: "staging",
  responses: [{ identifier: "proof_of_human", signal_hash: hashSignal(userId), proof: ["1", "2", "3", "4", "5"], nullifier, issuer_schema_id: 1, expires_at_min: 0 }],
});
const code = (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code ?? String(e));

const [a, b] = await db.insert(users).values([{ type: "guest", nickname: "World A" }, { type: "guest", nickname: "World B" }]).returning({ id: users.id });
try {
  const N = String(BigInt(`0x${randomBytes(16).toString("hex")}`));
  const M = String(BigInt(`0x${randomBytes(16).toString("hex")}`));
  check((await code(verifyWorld(d, a!.id, proof(a!.id, N), worldSaysYes))) === "ok", "person A verifies");
  check(sent!.url === "https://developer.world.org/api/v4/verify/rp_flow" && sent!.body.environment === "staging", "proof forwarded as-is to World's v4 verify, environment staging in the body");
  const [ua] = await db.select({ h: users.humanVerifiedAt }).from(users).where(eq(users.id, a!.id));
  check(Boolean(ua?.h), "A is marked verified human");
  check((await code(verifyWorld(d, a!.id, proof(a!.id, N), worldSaysYes))) === "ok", "A verifying again is fine");
  check((await code(verifyWorld(d, b!.id, proof(b!.id, N), worldSaysYes))) === "WORLD_TAKEN", "same human on a second profile → WORLD_TAKEN");
  const [ub] = await db.select({ h: users.humanVerifiedAt }).from(users).where(eq(users.id, b!.id));
  check(!ub?.h, "B stays unverified");
  check((await code(verifyWorld(d, a!.id, proof(a!.id, M), worldSaysYes))) === "WORLD_TAKEN", "A can't swap to a different World ID");
  check((await code(verifyWorld(d, b!.id, proof(a!.id, M), worldSaysYes))) === "WORLD_FAILED", "a proof made for A can't be used by B");
} finally {
  await db.delete(users).where(inArray(users.id, [a!.id, b!.id]));
  await client.end();
}
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
