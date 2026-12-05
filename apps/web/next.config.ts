import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // pm-AMM SDK is loaded via its CJS build at runtime (Node ESM BN caveat) — keep these out of the bundle
  serverExternalPackages: ["@nana/chain", "@pm-amm/sdk", "@anchor-lang/core", "@solana/web3.js", "@solana/spl-token"],
  // Browser and MCP-client calls go to the Nana API through this one origin.
  // Rewrites are fixed at build time, so NANA_API_URL must be set when building.
  async rewrites() {
    const api = process.env.NANA_API_URL;
    if (!api) return [];
    // One public origin: sign-in cookies, OAuth endpoints and /mcp must share it (Better Auth MCP flow).
    return [
      { source: "/api/:path*", destination: `${api}/api/:path*` },
      { source: "/mcp", destination: `${api}/mcp` },
      { source: "/.well-known/:path*", destination: `${api}/.well-known/:path*` },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }];
  },
};
export default config;
