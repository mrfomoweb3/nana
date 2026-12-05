"use client";
/**
 * Browser client for Better Auth on this origin (/api/auth is proxied to the Nana API).
 * oauthProviderClient adds the signed `oauth_query` from the page URL to sign-in and consent
 * requests, so the OAuth flow from Claude/ChatGPT continues after sign-in.
 */
import { createAuthClient } from "better-auth/react";
import { anonymousClient, emailOTPClient } from "better-auth/client/plugins";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

export const authClient = createAuthClient({
  plugins: [anonymousClient(), emailOTPClient(), oauthProviderClient()],
});

/** After sign-in or consent the server answers { redirect: true, url } for the OAuth flow. */
export function followRedirect(data: unknown): boolean {
  const url = (data as { url?: unknown } | null)?.url;
  if (typeof url === "string" && url) {
    window.location.href = url;
    return true;
  }
  return false;
}
