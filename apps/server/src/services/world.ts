/**
 * World ID 4.0: "one human, one Nana profile" (partner tech: World).
 *
 * Flow (docs.world.org/world-id/idkit/integrate):
 *   1. GET  /api/me/world  → our server signs an RP request (rp_context) for this person; the signal is their user id.
 *   2. The dashboard opens IDKit; the person approves in World App.
 *   3. POST /api/me/world  → we check the proof is for our action and this person, forward it as-is to
 *      POST {host}/api/v4/verify/{rp_id}, then store the nullifier. The nullifier is the same every time the same
 *      human verifies the same action, so the primary key (nullifier, action) stops one human backing two profiles.
 * The signing key never leaves the server. Off unless WORLD_APP_ID, WORLD_RP_ID and WORLD_RP_SIGNING_KEY are set.
 */
import { hashSignal } from "@worldcoin/idkit-core/hashing";
import { signRequest } from "@worldcoin/idkit-core/signing";
import { z } from "zod";
import { and, eq, users, worldIds } from "@nana/db";
import type { Deps } from "../deps.js";
import { LearnError } from "./learn.js";

/**
 * One verify host for every environment: the environment travels in the body ({ ...result, environment }).
 * Checked 2026-12-08 with our rp_id: developer.world.org runs the v4 check (fake proof → all_verifications_failed),
 * while staging-developer.worldcoin.org answers app_not_migrated (it is World's own staging, not for apps).
 * docs.world.org/world-id/idkit/integrate
 */
const VERIFY_HOST = "https://developer.world.org";

type Env = Deps["env"];
/** The hash World puts in each response for our signal (re-exported for scripts/tests). */
export const signalHash = (signal: string) => hashSignal(signal);
export const worldEnabled = (env: Env) => Boolean(env.WORLD_APP_ID && env.WORLD_RP_ID && env.WORLD_RP_SIGNING_KEY);

export type WorldRequest = {
  app_id: string;
  action: string;
  environment: "production" | "staging";
  signal: string;
  rp_context: { rp_id: string; nonce: string; created_at: number; expires_at: number; signature: string };
};

/** A freshly signed request for this person (5 minutes). */
export function worldRequest(env: Env, userId: string): WorldRequest {
  if (!worldEnabled(env)) throw new LearnError("WORLD_OFF");
  const sig = signRequest({ signingKeyHex: env.WORLD_RP_SIGNING_KEY!.replace(/^0x/, ""), action: env.WORLD_ACTION, ttl: 300 });
  return {
    app_id: env.WORLD_APP_ID!,
    action: env.WORLD_ACTION,
    environment: env.WORLD_ENV,
    signal: userId,
    rp_context: { rp_id: env.WORLD_RP_ID!, nonce: sig.nonce, created_at: sig.createdAt, expires_at: sig.expiresAt, signature: sig.sig },
  };
}

/** The parts of an IDKit v4 uniqueness result we rely on; everything else is forwarded untouched. */
const resultShape = z
  .object({
    protocol_version: z.literal("4.0"),
    action: z.string(),
    environment: z.string().optional(),
    responses: z.array(z.object({ identifier: z.string(), signal_hash: z.string().optional(), nullifier: z.string() }).loose()).min(1),
  })
  .loose();

/** Before calling World: the proof must be for our action and environment and carry this person's signal. */
export function checkWorldResult(raw: unknown, want: { action: string; environment: string; userId: string }) {
  const r = resultShape.safeParse(raw);
  if (!r.success) return null;
  const res = r.data;
  if (res.action !== want.action) return null;
  if (res.environment && res.environment !== want.environment) return null;
  const sh = signalHash(want.userId).toLowerCase();
  if (!res.responses.every((x) => x.signal_hash?.toLowerCase() === sh)) return null;
  return res;
}

const verifyReply = z.object({ success: z.boolean(), environment: z.string().optional(), nullifier: z.string().optional() }).loose();

/** Verify with World, then link the nullifier to this person. Returns when they were verified. */
export async function verifyWorld(d: Deps, userId: string, raw: unknown, fetchFn: typeof fetch = fetch): Promise<{ verifiedAt: Date }> {
  const env = d.env;
  if (!worldEnabled(env)) throw new LearnError("WORLD_OFF");
  const res = checkWorldResult(raw, { action: env.WORLD_ACTION, environment: env.WORLD_ENV, userId });
  if (!res) throw new LearnError("WORLD_FAILED");

  const url = `${VERIFY_HOST}/api/v4/verify/${encodeURIComponent(env.WORLD_RP_ID!)}`;
  let reply: z.infer<typeof verifyReply> | null = null;
  try {
    const http = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(raw as object), environment: env.WORLD_ENV }),
      signal: AbortSignal.timeout(15_000),
    });
    const parsed = verifyReply.safeParse(await http.json().catch(() => null));
    reply = parsed.success ? parsed.data : null;
    if (!http.ok || !reply?.success || (reply.environment && reply.environment !== env.WORLD_ENV)) {
      d.log.warn({ status: http.status, code: (reply as { code?: string } | null)?.code }, "world verify refused");
      throw new LearnError("WORLD_FAILED");
    }
  } catch (err) {
    if (err instanceof LearnError) throw err;
    d.log.warn({ err: String(err).slice(0, 200) }, "world verify unreachable");
    throw new LearnError("WORLD_FAILED");
  }

  const first = res.responses[0]!;
  const nullifier = reply.nullifier ?? first.nullifier;
  const now = d.now();
  return d.db.transaction(async (tx) => {
    const [mine] = await tx.select().from(worldIds).where(and(eq(worldIds.userId, userId), eq(worldIds.action, env.WORLD_ACTION))).limit(1);
    if (!mine) {
      await tx.insert(worldIds).values({ nullifier, action: env.WORLD_ACTION, userId, credential: first.identifier, createdAt: now }).onConflictDoNothing();
      const [owner] = await tx.select({ userId: worldIds.userId }).from(worldIds).where(and(eq(worldIds.nullifier, nullifier), eq(worldIds.action, env.WORLD_ACTION))).limit(1);
      if (owner?.userId !== userId) throw new LearnError("WORLD_TAKEN");
    } else if (mine.nullifier !== nullifier) {
      throw new LearnError("WORLD_TAKEN"); // this profile is already backed by a different human
    }
    const [u] = await tx.update(users).set({ humanVerifiedAt: now }).where(eq(users.id, userId)).returning({ at: users.humanVerifiedAt });
    return { verifiedAt: u?.at ?? now };
  });
}
