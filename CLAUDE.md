# Nana — rules for Claude Code
- Source of truth: NANA_BUILD.md. Read the relevant section before each task.
- Never invent an external API. Check node_modules/<pkg> types or llms.txt first
  (@pm-amm/sdk ships llms.txt). Mark anything unverified with // VERIFY and a link.
- @solana/web3.js must stay 1.98.x (pm-AMM peer). Do not upgrade it.
- Server imports @pm-amm/sdk via its CJS build or a bundler (Node ESM BN caveat).
- Money is bigint micro-units internally. Convert only at edges.
- No secrets in code, logs, tests or commits.
- Every user-facing string lives in packages/copy and follows §16.
- Every tool: zod schema, annotations, text + structuredContent, plain-language errors.
- Run `pnpm lint && pnpm typecheck && pnpm test` before saying a task is done.
- Do not mark anything done without running it. Record spike results in docs/spikes.md.
