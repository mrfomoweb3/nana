/**
 * A person's Nana profile, the same everywhere: in every chat (Claude, ChatGPT, …) and on the web dashboard.
 * The profile IS the Nana account (users row + its practice wallet), so anything changed in one place shows in all.
 *
 * Moving a profile to another chat or browser uses a one-time sync code (the TV / device-login pattern):
 * 6 characters, 10 minutes, one use, stored hashed in Better Auth's `verification` table. Redeeming it
 * (POST /api/auth/sign-in/sync-code, see auth.ts) signs that browser in as the same person, which also
 * finishes the OAuth flow when a chat app is adding Nana. Works for guests too: no email needed.
 */
import { createHash, randomInt } from "node:crypto";
import { sanitizeNickname } from "@nana/core";
import { and, authSchema, eq, gt, inArray, like, users } from "@nana/db";
import { money } from "@nana/copy";
import type { Deps } from "../deps.js";
import type { Session } from "../session.js";
import { leaderboardStanding } from "./leaderboard.js";
import { demoBalance, demoWallet, learnPositions, LearnError } from "./learn.js";

const { verification } = authSchema;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const SYNC_CODE_TTL_MS = 10 * 60_000;
const PREFIX = { code: "nana-sync:", link: "nana-link:" } as const;
type Kind = keyof typeof PREFIX;

export const normalizeSyncCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
const idFor = (code: string, kind: Kind) => `${PREFIX[kind]}${createHash("sha256").update(normalizeSyncCode(code)).digest("hex")}`;

/**
 * New one-time code for this person. A new typed code cancels their older typed codes (only the latest is live);
 * dashboard links are a separate kind, so making one never cancels a code someone is about to type.
 */
export async function createSyncCode(d: Deps, userId: string, kind: Kind = "code"): Promise<{ code: string; expiresAt: Date }> {
  const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const expiresAt = new Date(d.now().getTime() + SYNC_CODE_TTL_MS);
  if (kind === "code") await d.db.delete(verification).where(and(like(verification.identifier, `${PREFIX.code}%`), eq(verification.value, userId)));
  await d.db.insert(verification).values({ identifier: idFor(code, kind), value: userId, expiresAt });
  return { code, expiresAt };
}

/** Use a code once. Returns the person it belongs to, or null if it's wrong, used or expired. */
export async function redeemSyncCode(db: Deps["db"], code: string, now: Date): Promise<string | null> {
  if (normalizeSyncCode(code).length !== 6) return null;
  const [row] = await db
    .delete(verification)
    .where(and(inArray(verification.identifier, [idFor(code, "code"), idFor(code, "link")]), gt(verification.expiresAt, now)))
    .returning({ value: verification.value });
  return row?.value ?? null;
}

/** "XXX-XXX" for people to read and type. */
export const prettyCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;

/** Magic link that opens the dashboard signed in as this person (uses a fresh sync code). */
export async function dashboardLink(d: Deps, userId: string): Promise<{ url: string; expiresAt: Date }> {
  const c = await createSyncCode(d, userId, "link");
  return { url: `${d.env.WEB_URL.replace(/\/$/, "")}/link?code=${c.code}`, expiresAt: c.expiresAt };
}

export async function setNickname(d: Deps, userId: string, raw: string): Promise<string> {
  const nick = sanitizeNickname(raw);
  if (!nick) throw new LearnError("BAD_NICKNAME");
  await d.db.update(users).set({ nickname: nick }).where(eq(users.id, userId));
  return nick;
}

export type Profile = {
  nickname: string;
  type: Session["type"];
  synced: "email" | "code";
  /** Proved a unique human with World ID. */
  human: boolean;
  email: string | null;
  memberSince: string;
  wallet: { address: string; explorer: string; created: boolean };
  balance: bigint;
  balanceText: string;
  inPositions: bigint;
  inPositionsText: string;
  openBets: number;
  stats: { bets: number; wins: number; pnl: bigint; pnlText: string; rank: number | null; players: number };
};

const maskEmail = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_m, a: string, b: string, c: string) => `${a}${"•".repeat(Math.min(6, Math.max(2, b.length)))}${c}`);

/** Everything the profile card and dashboard header show. Creates (and funds) the practice wallet if missing. */
export async function profileFor(d: Deps, s: Session): Promise<Profile> {
  const [u] = await d.db.select({ email: users.email, createdAt: users.createdAt, human: users.humanVerifiedAt }).from(users).where(eq(users.id, s.userId)).limit(1);
  const w = await demoWallet(d, s.userId);
  const address = w.keypair.publicKey.toBase58();
  const [balance, positions, standing] = await Promise.all([demoBalance(d, w.keypair.publicKey), learnPositions(d, s.userId), leaderboardStanding(d, s.userId)]);
  const open = positions.filter((p) => p.status === "open" || p.status === "closed");
  const inPositions = open.reduce((a, p) => a + p.value, 0n);
  return {
    nickname: s.nickname,
    type: s.type,
    synced: u?.email ? "email" : "code",
    human: Boolean(u?.human),
    email: u?.email ? maskEmail(u.email) : null,
    memberSince: (u?.createdAt ?? d.now()).toISOString(),
    wallet: { address, explorer: `https://solscan.io/account/${address}?cluster=devnet`, created: w.created },
    balance,
    balanceText: money(balance, "learn"),
    inPositions,
    inPositionsText: money(inPositions, "learn"),
    openBets: open.length,
    stats: standing,
  };
}
