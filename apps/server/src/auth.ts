/**
 * Sign-in for Claude and ChatGPT (§2.3): Better Auth as an OAuth 2.1 server for MCP.
 * Set up from @better-auth/mcp@1.7.29's README and types:
 *  - mcp(): OAuth provider bound to our /mcp resource; serves /.well-known/oauth-protected-resource.
 *  - cimd(): Client ID Metadata Documents (MCP 2026-07-28 clients).
 *  - Open dynamic client registration too, for clients that still use RFC 7591.
 *  - jwt(): signs access tokens; requireMcpAuth verifies them in-process.
 * Sign-in methods: "Continue as guest" (anonymous), email one-time code (adults), and a Nana sync code
 * (same profile in another chat or browser, see sync-auth.ts).
 * Every Better Auth user gets a Nana `users` row with the same uuid.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { anonymous, emailOTP, jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { sanitizeNickname } from "@nana/core";
import { authSchema, users, type Db } from "@nana/db";
import type { Env } from "@nana/config";
import type pino from "pino";
import { syncCodePlugin } from "./sync-auth.js";

/** Resend's HTTP API (no SDK). Never logs the address or the code. */
async function sendOtpEmail(env: Env, to: string, otp: string): Promise<void> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM || "Nana <onboarding@resend.dev>", // empty counts as unset
      to,
      subject: `Your Nana code: ${otp}`,
      text: `Your Nana sign-in code is ${otp}. It works for 5 minutes. If you didn't ask for it, ignore this email.`,
    }),
  });
  if (!r.ok) throw new Error(`email send failed (${r.status})`);
}

export const emailSignInEnabled = (env: Env) => Boolean(env.RESEND_API_KEY) || env.NODE_ENV !== "production";

export function makeAuth(env: Env, db: Db, log: pino.Logger) {
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return betterAuth({
    appName: "Nana",
    baseURL: base,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [...new Set([env.WEB_URL, env.APP_URL, base])],
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    advanced: {
      database: { generateId: "uuid" },
      // Behind Railway's edge and the web proxy: read the real client IP for per-person rate limits.
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip", "x-envoy-external-address"] },
    },
    databaseHooks: {
      user: {
        create: {
          // Mirror every sign-in account into Nana's own users table (same id).
          after: async (u) => {
            const isGuest = Boolean((u as { isAnonymous?: boolean }).isAnonymous);
            // Better Auth names anonymous users "Anonymous"; Nana calls them guests.
            const nickname = isGuest ? "Guest" : (sanitizeNickname(u.name ?? "") ?? "Learner");
            await db
              .insert(users)
              .values({ id: u.id, type: isGuest ? "guest" : "adult", nickname, email: isGuest ? null : u.email })
              .onConflictDoNothing();
          },
        },
      },
    },
    plugins: [
      jwt(),
      anonymous(),
      syncCodePlugin(db),
      emailOTP({
        otpLength: 6,
        expiresIn: 300,
        async sendVerificationOTP({ email, otp }) {
          if (env.RESEND_API_KEY) return sendOtpEmail(env, email, otp);
          if (env.NODE_ENV !== "production") {
            log.warn("email sign-in code (dev only, no RESEND_API_KEY): %s", otp);
            return;
          }
          throw new Error("email sign-in is not configured");
        },
      }),
      mcp({
        resource: `${env.APP_URL.replace(/\/$/, "")}/mcp`,
        loginPage: `${env.WEB_URL.replace(/\/$/, "")}/login`,
        consentPage: `${env.WEB_URL.replace(/\/$/, "")}/consent`,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
  });
}

export type Auth = ReturnType<typeof makeAuth>;
