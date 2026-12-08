/**
 * Better Auth plugin: sign in with a Nana sync code (see services/profile.ts).
 * POST /api/auth/sign-in/sync-code { code } → same session cookie as any sign-in. When the page was opened by a
 * chat app adding Nana, the oauth-provider plugin sees `oauth_query` and finishes the OAuth flow for this person,
 * so the chat gets the same profile. Rate limited: 5 tries a minute per IP.
 */
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { errorText } from "@nana/copy";
import type { Db } from "@nana/db";
import { redeemSyncCode } from "./services/profile.js";

export const syncCodePlugin = (db: Db): BetterAuthPlugin => ({
  id: "nana-sync-code",
  endpoints: {
    signInSyncCode: createAuthEndpoint(
      "/sign-in/sync-code",
      { method: "POST", body: z.object({ code: z.string().min(4).max(16), oauth_query: z.string().optional() }) },
      async (ctx) => {
        const userId = await redeemSyncCode(db, ctx.body.code, new Date());
        const user = userId ? await ctx.context.internalAdapter.findUserById(userId) : null;
        if (!user) throw new APIError("BAD_REQUEST", { code: "BAD_SYNC_CODE", message: errorText("BAD_SYNC_CODE") });
        const session = await ctx.context.internalAdapter.createSession(user.id);
        if (!session) throw new APIError("INTERNAL_SERVER_ERROR", { message: errorText("INTERNAL") });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true });
      },
    ),
  },
  rateLimit: [{ pathMatcher: (p) => p === "/sign-in/sync-code", window: 60, max: 5 }],
});
