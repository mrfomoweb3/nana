import { randomBytes } from "node:crypto";
import { hashSignal } from "@worldcoin/idkit-core/hashing";
import { describe, expect, it } from "vitest";
import type { Deps } from "../deps.js";
import { LearnError } from "./learn.js";
import { checkWorldResult, verifyWorld, worldEnabled, worldRequest } from "./world.js";

const env = {
  WORLD_APP_ID: "app_test",
  WORLD_RP_ID: "rp_test",
  WORLD_RP_SIGNING_KEY: randomBytes(32).toString("hex"),
  WORLD_ACTION: "nana-one-human",
  WORLD_ENV: "staging",
} as unknown as Deps["env"];
const userId = "6f1c2c4e-1111-4222-8333-444455556666";
const want = { action: "nana-one-human", environment: "staging", userId };
const proof = (over: Record<string, unknown> = {}, resp: Record<string, unknown> = {}) => ({
  protocol_version: "4.0",
  nonce: "0x01",
  action: "nana-one-human",
  environment: "staging",
  responses: [{ identifier: "proof_of_human", signal_hash: hashSignal(userId), proof: ["1", "2", "3", "4", "5"], nullifier: "123", issuer_schema_id: 1, expires_at_min: 0, ...resp }],
  ...over,
});

describe("world id", () => {
  it("is off until app, rp and signing key are all set", () => {
    expect(worldEnabled(env)).toBe(true);
    expect(worldEnabled({ ...env, WORLD_RP_SIGNING_KEY: undefined } as Deps["env"])).toBe(false);
    expect(() => worldRequest({ ...env, WORLD_APP_ID: undefined } as Deps["env"], userId)).toThrow(LearnError);
  });

  it("signs a 5-minute request bound to this person", () => {
    const r = worldRequest(env, userId);
    expect(r).toMatchObject({ app_id: "app_test", action: "nana-one-human", environment: "staging", signal: userId });
    expect(r.rp_context.rp_id).toBe("rp_test");
    expect(r.rp_context.signature).toMatch(/^0x[0-9a-f]+$/i);
    expect(r.rp_context.expires_at - r.rp_context.created_at).toBe(300);
  });

  it("accepts only our action, environment and this person's signal", () => {
    expect(checkWorldResult(proof(), want)).not.toBeNull();
    expect(checkWorldResult(proof({ action: "other" }), want)).toBeNull();
    expect(checkWorldResult(proof({ environment: "production" }), want)).toBeNull();
    expect(checkWorldResult(proof({}, { signal_hash: hashSignal("someone-else") }), want)).toBeNull();
    expect(checkWorldResult(proof({}, { signal_hash: undefined }), want)).toBeNull();
    expect(checkWorldResult(proof({ protocol_version: "3.0" }), want)).toBeNull();
    expect(checkWorldResult({ nope: true }, want)).toBeNull();
  });

  it("refuses when World says no, without touching the database", async () => {
    const d = { env, now: () => new Date(), log: { warn: () => undefined }, db: {} } as unknown as Deps;
    const no = (async () => new Response(JSON.stringify({ success: false, code: "all_verifications_failed" }), { status: 400 })) as typeof fetch;
    await expect(verifyWorld(d, userId, proof(), no)).rejects.toMatchObject({ code: "WORLD_FAILED" });
    const down = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    await expect(verifyWorld(d, userId, proof(), down)).rejects.toMatchObject({ code: "WORLD_FAILED" });
    let called = false;
    const spy = (async () => ((called = true), new Response("{}"))) as typeof fetch;
    await expect(verifyWorld(d, userId, proof({ action: "other" }), spy)).rejects.toMatchObject({ code: "WORLD_FAILED" });
    expect(called).toBe(false);
  });
});
