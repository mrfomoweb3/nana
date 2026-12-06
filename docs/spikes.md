# Day-1 spikes (§19)

Record: result, numbers, go/pivot. Keep scripts in `scripts/spike-*.ts` as evidence.

## 2. pm-AMM — read-only part ✅ (2026-11-30)
Script: `pnpm tsx scripts/spike-pmamm-readonly.ts devnet|mainnet`

- devnet: `fetchAllMarkets(443)` → 1,901 markets in 2.8 s (public RPC); 1,664 use mock USDC `3WQ8hC…`; 105 open with liquidity.
- mainnet-beta: 10 markets, **0 open**. Nana's markets would be among the only live ones on mainnet.
- **Exact quote by simulation works**: $1 → YES on a live devnet market = 1.531089 shares, ~652k CU
  (including 3 idempotent ATA creates). Average price incl. fee 0.6531 vs pool price 0.6376.
  Check: 0.6376 / 0.98 = 0.6506, plus price impact → 0.6531. Consistent with the 2% fee on the input.
- `getTokenLargestAccounts` is rate-limited (429) on public devnet RPC → do not use on hot paths.
- Public RPC returns 429 under bursts → use OrbitFlare/Helius for the server (§3).

### Open question #4 (L_eff time unit) — sidestepped, not needed
The SDK math (`priceFromReserves(x, y, lEff) = Φ((y−x)/lEff)`) never derives lEff from L0.
The invariant gives `x/y = 1 − u/(uΦ(u)+φ(u))` with `u = (y−x)/L_eff`, which is a function of `u` only,
so price is solved from the reserve ratio (`packages/chain/src/pmamm-math.ts`). It does not depend on
the time unit or on the reserves' u128 fixed-point scale. Exact amounts come from `simulateSwapQuote`
(the same simulation the Solana Pay POST runs anyway, §13). Tested against `@pm-amm/sdk/math`.

### Quote source decision — simulation only
`scripts/spike-pmamm-scale.ts`: `math.estimateSwapOutput` does not reproduce real buys under any reserve-scale
hypothesis (raw, Q64.64, human). A USDC→YES buy mints a YES+NO pair and swaps the NO leg
(observed 1.531 ≈ 0.98 + ~0.55), so the SDK estimator is not the buy formula. **All quotes come from
`simulateSwapQuote`.** Signer for simulation: the user's demo wallet (devnet), the linked wallet (mainnet), or Nana's
funded authority/treasury before a wallet is linked. Do not show estimator output to users.

**Still to do in spike 2 (needs funded devnet keys):** `send.createMarket` (200 mock USDC, initialPriceBps 4000),
swap from a derived demo key, resolve, claim; confirm how to get mock USDC (Predict faucet / HACKATHON.md) and limits.

## 1. MCP in both hosts — TODO
## 3. Solana Pay → pm-AMM mainnet — TODO (needs funded mainnet authority + phone wallet)
## 4. Pyth — TODO (needs PYTH_API_KEY)
## 5. Jupiter Perps — TODO (FEATURE_REAL_PERPS=false until proven)
## 6. Gloam — TODO (FEATURE_GLOAM=false until proven)
## 7. Telegram questions — TODO (deadline, criteria, devnet traction counts?)

## Approval page + Solana Pay (built 2026-11-30)

- **Wallet adapter pinned for web3.js 1.98.** `@solana/wallet-adapter-react@0.15.40` / `-base@0.9.28` (Sep 2026)
  require `@solana/web3.js ^1.99`. We pin `0.15.39` / `0.9.27` (peer `^1.98.0`) to keep the pm-AMM peer.
  `wallets={[]}` = Wallet Standard auto-detect (Phantom, Solflare, Backpack). Verified in source: the
  adapter picks the chain from the Connection endpoint (`getChainForEndpoint`) and prefers the wallet's
  own `signAndSendTransaction`.
- **One intent → one landable tx.** `POST /api/pay/:id` stores the unsigned tx + `lastValidBlockHeight`.
  A re-POST from the same wallet while that tx can still land returns the SAME bytes (checked: identical
  md5 across 3 POSTs). Before building, we also check `getSignaturesForAddress(reference)`; if anything
  landed already (e.g. via the QR path), the intent is marked approved and the POST gets 409.
- **Re-quote = simulating the exact tx.** The swap carries `minOutput`, so a price move past slippage
  fails simulation with SlippageExceeded → "price moved". Tested on devnet: funded wallet → tx; empty
  wallet → INSUFFICIENT_BALANCE 422; expired → 410; used → 409; bad address → BAD_WALLET 400.
- **Wallet linking happens on `/submitted`, not on POST.** Linking at POST could lock in a wallet the
  user only connected and then abandoned. We link the wallet the tx was built for, once a signature is
  reported. Deviation from §7.3 step 4 wording; same intent.
- **`/api/intents/:id/submitted` auth.** §11 says session; web sign-in doesn't exist yet, so the intent
  id (uuid v4, 10-min life) is the capability, and `account` must equal the wallet the tx was built for.
  VERIFY: switch to the Better Auth session when web sign-in lands. The keeper still verifies on-chain.
- **Page states** are computed server-side: approved + chain status confirmed → "done" (read-only check;
  the keeper owns writing `filled`). Page sets `referrer: no-referrer` so the intent id never leaks.
- Dev preview: `scripts/dev-seed-intents.ts` creates one intent per state on devnet with a real
  simulated quote ($5 → 7.54 YES on dev-live-1, pool 63.8%).

## Sign-in for Claude / ChatGPT (built 2026-12-02)

- Better Auth 1.7.29 + `@better-auth/mcp` (OAuth 2.1 server) + `@better-auth/cimd` (Client ID Metadata
  Documents, MCP 2026-07-28) **and** open dynamic client registration (RFC 7591), so clients of either
  generation can register. Access tokens are JWTs (jwt plugin) bound to `APP_URL/mcp`; `/mcp` is wrapped in
  `requireMcpAuth(..., { resource: APP_URL/mcp })`. Without the explicit resource the 401 pointed at the
  wrong metadata URL (`/.well-known/oauth-protected-resource/api/auth`) — fixed and covered by the test.
- **One public origin.** The web app proxies `/api/*`, `/mcp`, `/.well-known/*` to the server, so the
  sign-in cookie, the OAuth endpoints and `/mcp` share an origin. `APP_URL = WEB_URL = BETTER_AUTH_URL`.
- Sign-in: "Continue as a guest" (anonymous plugin) and email one-time code (Resend; in dev the code is
  logged, in production without `RESEND_API_KEY` the email option is hidden). Better Auth ids are uuids;
  a user-create hook mirrors each account into Nana's `users` table with the same id (guest → `guest`,
  email → `adult`). Child seat codes come with family groups (Phase 7).
- Registered "web" clients must use https redirect URIs (Claude/ChatGPT do).
- Authorize answers a browser navigation with 302 → `/login?…&exp=&sig=`, other clients with `{redirect,url}` JSON.
- `scripts/smoke-oauth.ts` runs the whole client flow (discovery → register → authorize with PKCE → guest →
  consent → token → `tools/list` → `nana_start`): ALL PASSED locally.
- MCP transport stays `legacy: "stateless"` until spike 1 shows which protocol versions Claude and ChatGPT send.

## Learn mode on devnet + dashboard (built 2026-12-02)

- **Nana's own demo dollars.** Devnet SOL airdrops are closed (faucet.solana.com only) and the PREDICT mock
  USDC mint (`3WQ8…`) is controlled by its team. The pm-AMM accepts any collateral mint (2,936 devnet markets:
  266 use other mints), so Learn mode uses Nana's mint `HUof9WyipUEpQpn6EpVfZysUEkrZp8L3esaPtka1bPwS`
  (6 dp, authority = LEARN_TREASURY). Real mode is unchanged: mainnet USDC.
- **Protocol DAO fee account.** Half of each 2% fee goes to PROTOCOL_DAO `4qXy…` in the collateral token. With a
  new mint the DAO had no token account → every swap failed with Anchor 3012 AccountNotInitialized.
  `scripts/learn-setup.ts` now creates it (idempotent).
- **Treasury pays fees.** Demo wallets hold no SOL; the treasury is fee payer and ATA rent payer for funding,
  buys, sells and quotes. Simulating with the demo wallet as payer fails with AccountNotFound.
- **winningSide = 0 unsettled, 1 YES, 2 NO** (2,201 resolved devnet markets: only 1 and 2 when resolved).
- **Sell all** sells the exact on-chain balance (2-dp share strings left dust); positions under 0.01 share are hidden.
- Separate DEMO_WALLET_MASTER_SEED for local vs production (same seed would give both the same wallets).
- Keeper (in-process, KEEPER_ENABLED only in production) created 9 devnet ladders on first run, 0 failures.
- Verified end to end in a real browser, locally and on production: guest → 1,000 demo dollars → quote →
  buy 18.03 YES → position valued live → sell for 9.60 → history 2 rows.

## Settlement (built 2026-12-02)

- Keeper checks every minute. After `resolveAfter` (close + 60 s): Pyth Benchmarks price at exactly `closesAt`
  (must be within 5 s of close, confidence ≤ 0.5%, else retry), decide YES if price > strike, store evidence
  (url, feed, publishTime, price, conf, strike, sha256 of the raw response), `send.resolveMarket`,
  `send.claimLpResiduals` (Nana's seed back), then Learn auto-claim for every winner (kind "claim" in trades).
  Already-resolved-on-chain markets are only synced; a chain/DB disagreement is logged and never overwritten.
- pm-AMM minimum market duration is 300 s (InvalidDuration below that; shortest devnet market seen: 301 s).
- Devnet test (`scripts/settle-test.ts`): 7-minute SOL>$72 market, one YES and one NO buyer. Pyth at close
  $72.129 ±0.045 → YES; resolved on-chain; YES buyer auto-paid 5.13 for 5.13 shares; NO buyer lost 5.
- Bug found in production: ladders recomputed strikes from the live price each tick, so a drift created an extra
  strike (btc-above-63000). Now one ladder per coin per close (checked by asset + closesAt).

## Dec 6 — hourly markets (PRD M1)

- **Cost per market:** 0.0278 devnet SOL from the authority (measured on two create txs). pm-AMM has no close-market
  instruction, so the rent is not reclaimable. Hourly × SOL/BTC/ETH = 72 markets/day ≈ 2.0 devnet SOL/day.
  `HOURLY_ASSETS` controls which coins; daily ladders are off (`DAILY_LADDERS=false`).
- **Coinbase candles can be unreachable:** on a local hotspot DNS, api.exchange.coinbase.com (and Kraken, Binance,
  OKX) return NXDOMAIN; Pyth Hermes works. Now non-fatal: markets open at 50/50 (right for strike = spot) and
  explain_market gives a Pyth-only read. Railway reaches Coinbase fine.
- **Judge path verified on devnet** (`scripts/learn-flow.ts`): market `sol-1h-20261206-0615-learn` created, all
  chat tools, `/t/:id` re-quote + confirm (tx 4CGveqpm…), second confirm refused with INTENT_USED.
- **Settled (Dec 6):** same market, Pyth $58.860001 at publishTime 1796537700 (= 06:15:00 UTC exactly) vs line $58.70
  → YES; resolve tx 3JvyFLc2…, auto-claim paid 9.723954 demo dollars (claim tx 46mScrhS…). A first settle attempt hit
  an intermittent local DNS failure ("fetch failed") and simply retried on the next run — nothing was written.
