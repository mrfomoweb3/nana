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

## Spike B4: PDA market authority + Pyth PriceUpdateV2 resolver — **YES** (2026-12-07)

**Question (READY.md §3.4):** Can a pm-AMM market's `authority` be a PDA of a tiny program that only resolves from a verified Pyth `PriceUpdateV2` account?

**Verdict: YES.** Confirmed from both the `@pm-amm/sdk@0.2.0` Anchor IDL and live resolved markets already running on Solana devnet. **Not built** (research-only per READY.md; wait for owner go-ahead).

### 1. Evidence from `@pm-amm/sdk@0.2.0` IDL (`src/idl/pm_amm.json`, `dist/index.cjs`)

- **`initialize_market`** (disc `[35,35,189,193,155,48,170,203]`): `authority` is `mut SIGNER`, with no curve restriction and no separate payer account — `authority` pays rent for `market`, `yes_mint`, `no_mint`, `vault`, and both Metaplex metadata accounts via `system_program::create_account`.
  - **Key constraint:** Solana's `system_program::create_account` rejects debiting a program-owned account that carries data. Therefore the `authority` PDA **must be a system-owned, 0-data PDA** (`owner = SystemProgram`, `dataLen = 0`, funded with >= 0.028 SOL). Any resolver configuration (`feed_id`, `strike`, `expo`, `comparator`, `end_ts`) must live in a **separate** program-owned state PDA.
- **`resolve_market`** (disc `[155,23,80,173,46,74,23,239]`): takes only `signer: ro SIGNER` and `market: mut`, checking `signer.key() == market.authority`. A standard `invoke_signed` CPI using the authority PDA's seeds satisfies it cleanly.
- **`swap`**: `creator_usdc` is `mut OPTIONAL`, and `@pm-amm/sdk@0.2.0` (`dist/index.cjs:612`) already derives it with `allowOwnerOffCurve = true` (`getAssociatedTokenAddress(collateralMint, authority, true)`), so swaps work out of the box when `market.authority` is an off-curve PDA.
- **`deposit_liquidity` & `claim_lp_residuals`**: take `signer` (any LP, not `market.authority`) and derive `lp_position = ["lp", market, signer]`. Nana's regular EOA (`LEARN_AUTHORITY` / `LEARN_TREASURY`) can keep seeding liquidity and reclaiming LP residuals directly — only `initialize_market` and `resolve_market` need the resolver PDA.

### 2. Live on-chain devnet evidence (verified 2026-12-07)

- **Existing PDA-authority markets on devnet:** scanned 12,908 pm-AMM markets (`443` B layout) on `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`; **3,057 already use off-curve (PDA) authorities**, including resolved markets.
- **End-to-end live proof** on market `184ew21t415WJ7gPcnU3pJ2ft8ft7vWFsu5jTu5CbEx`, authority `5Q1oELkboALkuu4B5cthvwqro8HNXwdeQv4hhWMuVZCs` (off-curve, `owner = 11111111111111111111111111111111`, `dataLen = 0`, PDA of program `7Gc2s5TxfGmceUV3JjhMKesCpChkEVSmDE3QqUzEcy8d`):
  - **Create tx** `5bHeUprvzhh5UnXLM8jy8tYm3g95dSn3feV2hpn97BT3b7kbEFtaDDPkd6o7oAo7HpZEyyGZRYn3nFTufNAoxAwp`: resolver program CPIs `pm_amm::InitializeMarket` (119,689 CU) + `DepositLiquidity` (546,097 CU) in one tx (`710,029` CU total, `err: null`).
  - **Pyth-verified resolve tx** `3L3f2M4rrrRBiZ5y5ts4LtkgrpRMDPrQJ6XN2fwi8kbaqSnzdNb6cEVebRrkzJfCdCjP5N8GcbsQYxbpJv78cjfR` (`55,017` CU total, `18,030` lamports fee, `err: null`):
    1. `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` (`Pyth Solana Receiver`) `PostUpdate` (30,467 CU) writes a verified `PriceUpdateV2` account.
    2. Resolver program `SettleRound` (20,757 CU) reads `PriceUpdateV2` and CPIs `pm_amm::ResolveMarket` (8,958 CU) with the PDA authority (`winning_side=Yes`).
    3. `CloseEncodedVaa` (1,194 CU) + `ReclaimRent` (2,449 CU) reclaim temporary Pyth VAA/update rent in the same tx.
- **Pyth `PriceUpdateV2` accounts on devnet:** `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` (Receiver) and `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT` (Push Oracle) are live and executable. Push feed PDAs (134 B, disc `22f123639d7ef4cd`, `VerificationLevel::Full`): SOL `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`, BTC `4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo`, ETH `42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC`. Devnet push feeds can lag a few minutes (ETH observed ~3.5 min behind SOL), so for exact-second close (`|publish_time - end_ts| <= 5`), the pull flow (`PostUpdate` from Pyth Benchmarks/Hermes VAA + resolve + `CloseEncodedVaa`/`ReclaimRent`) is strictly better than reading the push account.

### 3. Minimal resolver architecture (if approved to build)

- **Accounts (2 PDAs):**
  1. `authority` (`["authority"]` or `["authority", market_id_le]`): system-owned, 0-data PDA; acts as `market.authority` and rent payer for `initialize_market` / signer for `resolve_market`.
  2. `rule` (`["rule", market]`): program-owned state PDA (~100 B) storing `{ market, feed_id: [u8; 32], strike_i64, strike_expo, comparator, end_ts, max_skew_secs, max_conf_bps }`.
- **Instructions (2 required, 1 optional):**
  1. `create_price_market`: creates `rule` PDA, transfers exact market rent from caller to `authority` PDA, CPIs `pm_amm::initialize_market` via `invoke_signed`. Caller then calls `pm_amm::deposit_liquidity` directly from EOA.
  2. `resolve_from_pyth` (**permissionless**): checks `price_update.owner == PYTH_RECEIVER`, `VerificationLevel::Full`, `feed_id == rule.feed_id`, `|publish_time - rule.end_ts| <= max_skew_secs`, `conf * 10_000 <= price.unsigned_abs() * max_conf_bps` (<= 0.5%), compares scaled `i128` price vs strike, CPIs `pm_amm::resolve_market` via `invoke_signed`, and closes `rule` PDA to reclaim rent. No admin override instruction.
  3. *(Optional)* `sweep_creator_fees`: transfers accumulated 1% swap fees from `authority`'s off-curve collateral ATA to Nana's treasury.

### 4. Go / hold recommendation

- **Feasibility:** 100% viable, low CU (~55k CU to settle), zero changes needed to pm-AMM or `@pm-amm/sdk`.
- **Schedule trade-off:** Building, testing, and deploying a new Anchor Rust program (~200 LOC, ~1.5–2 devnet SOL deploy rent) plus wiring Wormhole/Pyth VAA posting into `apps/server/src/jobs/settle.ts` is ~0.5–1 day of work. Hold until the owner approves; keep current trusted-keeper settlement + published Pyth proofs as the safe V1 path.

## In-chat bet card (MCP Apps) — verified 2026-12-07

- `create_trade_link` now carries `_meta.ui.resourceUri = ui://nana/quote-card.html` (built by `apps/widgets`, served as
  `text/html;profile=mcp-app`). The card re-quotes on open and confirms on tap through two tools with
  `_meta.ui.visibility = ["app"]` (`trade_link_quote`, `trade_link_confirm`): hosts hide them from the model, so only the
  person's tap places a bet. Both check the intent belongs to the signed-in user (else NOT_FOUND).
- `scripts/card-flow.ts` against a local server on devnet: ALL PASSED — card served, tools app-only, another user's
  confirm refused, re-quote, confirm placed the bet (tx 5y1cJudc…), second confirm → INTENT_USED, get_positions shows it.
- Rendered in a local `AppBridge` host (dark, light, done state): handshake, auto-resize and theme all work. Not yet
  seen inside claude.ai / ChatGPT themselves — check after deploy.

## Profile + cross-chat sync — verified 2026-12-08

- One profile everywhere: the profile IS the Nana account (users row + its practice wallet). New tools `my_profile`
  (profile card, also "create my wallet": the wallet is made and funded on first use), `set_nickname`, `get_sync_code`.
- Moving a profile to another chat/browser: one-time 6-character sync code (10 min, one use, sha256-hashed in Better
  Auth's `verification` table), redeemed at `POST /api/auth/sign-in/sync-code` (custom Better Auth plugin,
  `apps/server/src/sync-auth.ts`, 5 tries/min). Redeeming sets a session cookie, which also finishes an OAuth flow when
  a chat app is adding Nana. Dashboard magic links (`/link?code=…`) are a separate code kind so making one never
  cancels a code someone is typing. Works for guests: no email needed (production has no RESEND_API_KEY).
- `scripts/profile-flow.ts` against a local server on devnet: ALL PASSED (real anonymous guest → profile, nickname,
  sync code redeemed once, reuse refused, same wallet). OAuth simulation: a second "chat app" (https redirect URI)
  signed in with a sync code and got the SAME wallet.
- `/link?code=…` on the local web build signs in and lands on the restructured dashboard (header with editable
  nickname + wallet, 5 stats, Trade / Positions / History / "Use this profile in every chat" tabs).
- Widgets: autoResize alone did not report height changes after a redraw in the local host (the profile card stayed
  short after the sync code appeared; the bet card stayed tall after Confirm). Fix: `apps/widgets/src/fit.ts` reports
  the measured height after every render. Verified heights now follow content (profile 650 → 723, bet card 676 → 344).
  Still to see inside claude.ai / ChatGPT after deploy.

## Partner tech: World ID + Solflare/Phantom — 2026-12-08

- **World ID 4.0 (World): "one human, one profile".** `@worldcoin/idkit` 4.6.0 on the dashboard (IDKitRequestWidget,
  `proofOfHuman`, v4 proofs only), `@worldcoin/idkit-core` 4.6.0 on the server. API taken from the packages' .d.ts files
  and docs.world.org/world-id/idkit/integrate. `GET /api/me/world` signs an RP request (`signRequest`, 5 min,
  signal = user id); `POST /api/me/world` checks action + environment + every `signal_hash == hashSignal(userId)`,
  forwards the result as-is to `POST {host}/api/v4/verify/{rp_id}`, then stores the nullifier in `world_ids`
  (PK nullifier+action, unique user+action; migration 0006) and sets `users.human_verified_at`.
  Badge "✓ Verified human" on the dashboard and the in-chat profile card.
  - `services/world.test.ts` (4 tests) and `scripts/world-flow.ts` on local Postgres with World's reply faked:
    ALL PASSED (verify, idempotent re-verify, same human on 2nd profile → WORLD_TAKEN, no swapping World IDs,
    a proof made for A refused for B).
  - Over HTTP on the local server: signing works, a bad proof → WORLD_FAILED, dashboard shows the button.
  - Our app is registered (rp_id set). Probe with a fake proof: developer.world.org/api/v4/verify/{rp_id} →
    400 all_verifications_failed (app found, proof checked); staging-developer.worldcoin.org → app_not_migrated.
    So every environment verifies at developer.world.org with `environment` in the body (fixed in world.ts).
  - Still to do: a real run with the simulator (simulator.worldcoin.org, WORLD_ENV=staging), then production.
- **Solflare + Phantom on phones.** The bet page (`/t/:id`, own-wallet option) offers "Open in Phantom" /
  "Open in Solflare" when no wallet is injected, using the documented browse deeplinks
  (`https://phantom.com/ul/browse/<url>?ref=<ref>`, `https://solflare.com/ul/v1/browse/<url>?ref=<ref>`).
  Desktop Solflare already worked through Wallet Standard auto-detect. Not yet tried on a real phone.

## Interactive chart card (TradingView charting) — 2026-12-08

- `analyze_chart` now opens `ui://nana/chart-card.html`: TradingView **Lightweight Charts 5.3.0** (Apache-2.0, bundled
  into the card, attribution logo on), so no outside script or nested iframe is needed. MCP Apps does let a card ask
  for nested frames (`csp.frameDomains` in ext-apps 2.0.4), but whether Claude/ChatGPT honour it is unverified,
  so the full TradingView site is a button (`openLink` to tradingview.com, COINBASE:<ASSET>USD) instead of a frame.
- Draws candles + volume + EMA 20/50, the brain's floors/ceilings (max 2 each) and, with a market, the YES strike
  line; crosshair OHLC readout; zoom/pan by mouse and touch; opens on the latest 120 of 300 bars. 1H/4H/1D and a 30 s
  live refresh (keeps the zoom) use the new app-only `chart_view` tool (no brain_calls row). "Bet YES/NO" and
  "Explain this chart" hand a message to the chat (`sendMessage`, falls back to `updateModelContext`); "Expand" asks
  for fullscreen when the host offers it. `get_brain_track_record` (same card) shows its text.
- `chart.test.ts` (4 tests): 300 bars, EMAs aligned, 24 h change, ≤2 levels, strike passed through, short history.
- `scripts/chart-flow.ts` on a local server: ALL PASSED (card linked, chart_view app-only, HTML served as an MCP App).
  Price data skipped there: this machine can't reach api.exchange.coinbase.com (DNS); production already fetches it.
- Rendered in the local AppBridge host with the real payload builder (simulated SOL candles): dark 680 px, light
  360 px phone width, 4H tap → chart_view:4h, height follows content. Not yet seen inside claude.ai / ChatGPT.
