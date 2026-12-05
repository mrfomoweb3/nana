/**
 * Session resolution for MCP requests. The OAuth layer (Better Auth MCP plugin, §2.3) validates the
 * bearer token and gives us a user id; we load the user row here.
 */
import type { AccountType } from "@nana/core";
import { eq } from "@nana/db";
import { users, type Db } from "@nana/db";

export type Session = {
  userId: string;
  type: AccountType;
  nickname: string;
  realGateAt: Date | null;
  country: string | null;
  selfExcludedUntil: Date | null;
};

export async function loadSession(db: Db, userId: string): Promise<Session | null> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.deletedAt) return null;
  return {
    userId: u.id,
    type: u.type,
    nickname: u.nickname,
    realGateAt: u.realGateAt,
    country: u.country,
    selfExcludedUntil: u.selfExcludedUntil,
  };
}
