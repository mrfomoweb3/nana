# Nana — launch runbook: devnet → mainnet, predictions + perps

Deadline: **Tue 8 Dec 2026, 4:00pm ET**. Plan to submit by 12:00 ET.
Each step has an owner (**You** = needs your account, money or a decision; **Claude** = code), a
command or action, and a check that proves it worked. Do not start a phase until the previous
phase's checks pass. Status on Dec 2: ✅ done · 🔨 to build · ⏳ blocked on you.

Facts used below come from NANA_BUILD.md §2 (pm-AMM, Pyth, Jupiter, Solana Pay). Anything marked
**VERIFY** has not been tested yet and must be proven in its spike before money goes in.

---

## 0. What you need to provide (start these today, in this order)

| # | Item | Why | Rough cost |
|---|---|---|---|
| 1 | **Hosting** for 4 things: web (Next.js), API server (Node, long-running), Postgres, Redis. One provider is simplest (e.g. Railway, Render or Fly; web can also go on Vercel). | Claude and ChatGPT can only reach Nana over public HTTPS. | Free tiers to ~$20 for the week |
| 2 | **A domain** (or the host's free subdomain), HTTPS on. | `APP_URL`, OAuth redirect URLs and Solana Pay links all use it. Must not change after Phase 2. | $0–15 |
| 3 | **Mainnet RPC key** (OrbitFlare free week for this hackathon, or Helius free tier). Ask that `getProgramAccounts` and `simulateTransaction` are allowed. | The public mainnet RPC rate-limits hard and fails under a demo. | $0 |
| 4 | **`PYTH_API_KEY`** | Every Pyth Benchmarks/Hermes call needs it (§2.4). Needed for chart data on the server and for settlement. | $0 |
| 5 | **Resend key + sender domain** (`RESEND_API_KEY`, `EMAIL_FROM`) | Email sign-in codes for adults. | $0 |
| 6 | **Devnet mock-USDC source** for `3WQ8hC…` (ask the PREDICT/pm-AMM team in the hackathon chat for a faucet or a transfer). | Funds Learn-mode demo wallets (1,000 each) and Learn market seeds (200 each). | $0 |
| 7 | **Mainnet authority wallet** — a NEW keypair used only by Nana: ~0.6 SOL + ~$150 USDC. | Creates, seeds and resolves Real markets; receives the 1% creator fee. | see §8 |
| 8 | **Your own phone wallet** (Phantom, Solflare or Backpack) with ~$30 USDC + 0.05 SOL on mainnet. | You test every real flow as a user: predictions and a $10 perp. | $30 (mostly returned) |

Never paste private keys into chat. Put them straight into the host's secret settings (§2.3).

---

## Phase 1 — Keys and wallets (Dec 2) · You + Claude

1. **Claude:** add `scripts/keys-new.ts` 🔨 that generates the four keypairs below and prints only
   their public keys, writing the secret bytes to files in a folder outside the repo
   (`~/nana-keys/`, mode 600).
   | Key | Network | Funding |
   |---|---|---|
   | `LEARN_TREASURY_KEY` | devnet | 5 SOL (faucet) + mock USDC |
   | `LEARN_AUTHORITY_KEY` | devnet | 5 SOL (faucet) |
   | `DEMO_WALLET_MASTER_SEED` | devnet | none (32 random bytes) |
   | `REAL_AUTHORITY_KEY` | mainnet | 0.6 SOL + $150 USDC (item 7) |
2. **You:** fund the devnet keys: `solana airdrop 2 <pubkey> --url devnet` (repeat; or faucet.solana.com).
3. **You:** send 0.6 SOL + $150 USDC to the `REAL_AUTHORITY_KEY` pubkey from an exchange or your wallet.
   Send a tiny test amount first.
4. **Claude:** `scripts/keys-check.ts` 🔨 prints SOL and USDC balances of all four.
   **Check:** devnet treasury ≥ 5 SOL and has mock USDC; mainnet authority shows 0.6 SOL and $150 USDC.
5. Back up `~/nana-keys/` to an encrypted place (password manager file attachment). Losing
   `REAL_AUTHORITY_KEY` means Real markets can never be resolved (§2.1: resolve is authority-only).

---

## Phase 2 — Sign-in and deploy (Dec 2) · Claude + You

Goal: Nana works as a connector in Claude and ChatGPT over HTTPS. Every demo depends on this.

**2.1 Better Auth (Claude 🔨)**
- Wire `better-auth@1.7.29` + `@better-auth/mcp` exactly as its README says: `/api/auth/*`,
  `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`.
- Sign-in methods: email one-time code (adults), "Continue as guest", seat code (children, §4.1).
- Replace the dev bearer check in `apps/server/src/index.ts` with the Better Auth MCP session;
  keep `NANA_DEV_AUTH=false` in production (the config already refuses it when `NODE_ENV=production`).
- Decide `legacy: "stateless"` vs `"reject"` from what spike 1 shows (§19).
- Tests: unauthenticated `/mcp` → 401 with `WWW-Authenticate`; child token never lists real tools (exists in smoke test).

**2.2 Production build (Claude 🔨)**
- Server: `pnpm --filter @nana/server build` → `node dist/index.js`. Add `Dockerfile`s or the host's
  build config for server and web; add `start` scripts that run `drizzle-kit migrate` first.
- Web: Next.js standalone output; `NANA_API_URL` and `APP_URL` set at **build** time (rewrites are baked in).
- One public origin: web serves the site and proxies `/api/*`, `/mcp`, `/.well-known/*` to the server,
  so `APP_URL` = `WEB_URL` = `https://<your-domain>`. One origin keeps OAuth and Solana Pay simple.
- Content-Security-Policy on web; CORS allow-list; Redis rate limits (§13).

**2.3 Environment (You, in the host's secret settings)** — names from `packages/config`:
```
NODE_ENV=production   APP_URL=https://<domain>   WEB_URL=https://<domain>
DATABASE_URL=…        REDIS_URL=…               BETTER_AUTH_SECRET=<32+ random chars>
BETTER_AUTH_URL=https://<domain>   RESEND_API_KEY=…   EMAIL_FROM=Nana <hi@<domain>>
RPC_MAINNET_URL=<item 3>   RPC_DEVNET_URL=<item 3 devnet or public>   PYTH_API_KEY=…
LEARN_TREASURY_KEY=… LEARN_AUTHORITY_KEY=… DEMO_WALLET_MASTER_SEED=… REAL_AUTHORITY_KEY=…
FEATURE_REAL_MODE=false   FEATURE_REAL_PERPS=false   TRADING_PAUSED=false
GEO_BLOCKED_COUNTRIES=US,…  (your call after reading §10)   NANA_DEV_AUTH=false
```
Start with `FEATURE_REAL_MODE=false`. It turns on in Phase 5 only after the checks pass.

**2.4 Deploy and check (You + Claude)**
- **Check:** `https://<domain>/healthz` → `{"ok":true}` with db, rpcDevnet, rpcMainnet all true.
- **Check:** landing, `/connect`, `/approve/<seeded id>` load over HTTPS.
- **Spike 1 (You):** add the connector in Claude (Settings → Connectors → Add custom connector →
  `https://<domain>/mcp`) and in ChatGPT developer mode. Sign in. Say "Hi Nana, teach me with demo money".
  **Check:** `nana_start` answers in both. Record the result in `docs/spikes.md`.
- Take the `/connect` screenshots now (§9).

---

## Phase 3 — Nana's own markets on devnet (Dec 3) · Claude

The pm-AMM bounty needs the pm-AMM to be the core, with real on-chain markets Nana creates.

1. **Keeper service (Claude 🔨)**, `apps/keeper`, one process, jobs on a timer with Redis locks:
   - `create-daily-ladders` at 16:05 UTC: for SOL, BTC, ETH, strikes = spot (Pyth) rounded to step
     × {0.95, 1.00, 1.05}; `initialPriceBps` = brain probability clamped 500..9500;
     `send.createMarket({ name ≤ 64 bytes, durationSecs: 86400, initialPriceBps, depositUsdc })`
     with `LEARN_AUTHORITY_KEY`, seed 200 mock USDC; insert the full spec (§5.2) into `markets`.
   - `settle-price-markets`: at `resolveAfter`, Pyth Benchmarks price **at `closesAt`**, refuse if
     conf > 0.5% (retry), decide side, store evidence JSON + response hash, `ix.resolveMarket`, save sig.
   - `heartbeat` for `/healthz`.
2. **First run by hand:** `pnpm --filter @nana/keeper run once create-daily-ladders --network devnet`.
   **Check:** 9 new markets in `markets`, each PDA visible on Solscan devnet, odds ≈ seed price.
3. **Settlement test:** create one 15-minute devnet market, let it expire, run `settle-price-markets`.
   **Check:** resolved on-chain, evidence JSON stored, `get_market` shows the outcome.

---

## Phase 4 — Learn mode predictions, end to end (Dec 3) · Claude

1. **Demo wallets 🔨:** on first `nana_start`, derive the user's devnet keypair from
   `DEMO_WALLET_MASTER_SEED` (code exists in `packages/chain/keys.ts`), send 0.05 SOL + 1,000 mock
   USDC from the treasury, insert `wallets` row (kind `demo`). `get_learn_money` tops up once a day.
2. **`place_prediction` (learn) 🔨:** limits (`packages/core`) → simulate quote →
   `minOutput = quote × (1 − 100 bps)` → server signs with the user's demo key → send → record
   `trades` row → receipt with Solscan devnet link.
3. **`get_portfolio`, `sell_prediction`, auto-claim after settlement 🔨.**
4. **Widgets 🔨** (`apps/widgets`, Vite single-file, Atkinson font, 320 px): market-card, quote-card,
   receipt-card. Register with `registerAppResource`.
   **Check (in Claude and ChatGPT):** "Will SOL be above $<strike> tomorrow?" → market card →
   "Put 20 demo dollars on YES" → receipt with a working Solscan link. Same in ChatGPT.

---

## Phase 5 — Real-money predictions on mainnet (Dec 4) · Claude + You

**5.1 Hardening before any mainnet transaction (Claude 🔨)**
- **Priority fees.** Today the swap tx only sets a CU *limit* (1.4M). On mainnet add
  `setComputeUnitPrice` from `getRecentPrioritizationFees` (cap it), and set the CU limit to the
  simulated `unitsConsumed × 1.2` so users don't overpay. Same for market creation and resolve.
- **Confirm keeper job `confirm-real-trades`:** polls `getSignaturesForAddress(reference)` for pending/approved
  intents, parses token balance changes, writes `trades`, marks intent `filled`/`failed`, expires old ones.
- **Real gate (`real_mode_setup` + `/real-setup` page):** Terms + Risk notice, 18+, country from IP
  header not in `GEO_BLOCKED_COUNTRIES`, daily cap (default $20). Children never see it.
- **`place_prediction` (real):** gate + limits + market open + ≥ $1 → intent (10-min expiry, minOutput
  at 150 bps) → quote-card with Approve link + QR. (Approval page + Solana Pay are ✅ built.)
- **`get_trade_status`, `claim_winnings` (real, via intent).**
- `/settings`: lower/raise caps (raise = wallet signature + 24 h), self-exclusion, linked wallet.

**5.2 First mainnet markets (You approve, Claude runs)**
- Set `MAX_REAL_MARKETS_PER_DAY=3`, `REAL_SEED_USDC_PER_MARKET=25`.
- Run `create-daily-ladders --network mainnet` once **for SOL only** (3 markets, ~0.1 SOL + $75).
  **Check:** 3 market PDAs on Solscan mainnet, authority = `REAL_AUTHORITY_KEY`, odds sensible.

**5.3 First real trade (You, with your phone wallet)**
- Set `FEATURE_REAL_MODE=true`. In Claude: finish the Real setup, then "Put $1 on YES".
- Tap Approve (phone, Solana Pay QR) → wallet shows "Buy YES $1.00 · …" → sign.
  **Check:** intent `filled`, receipt shows shares, Solscan shows the swap with the reference key,
  your wallet holds YES tokens, Nana's authority received $0.01 creator fee.
- Repeat from the desktop page with wallet extension (web path). Try a wrong wallet → refused.
- **Settlement + claim on mainnet:** let a market settle, say "claim my winnings".
  **Check:** USDC back in your wallet; `docs/evidence.md` gets create / swap / resolve / claim signatures.

**Go / no-go for leaving Real mode on:** all checks above pass; `TRADING_PAUSED=true` tested (every write
tool and `/api/pay` answer "Trading is paused for safety"); authority balance alert set (§9).

---

## Phase 6 — Perps (Dec 5) · Claude + You

**6.1 Learn mode: practice perps (Claude 🔨, no chain)**
- `open_practice_perp` / `close_practice_perp`: `planPerp` from `packages/brain/perps.ts` ✅ (stop 1.5×ATR,
  TP 2× stop, liquidation by 1% maintenance, refuses if stop within 1×ATR of liquidation).
- Keeper `tick-paper-perps` every 30 s with Pyth price: stop, take-profit, liquidation; P/L in demo dollars.
- Shown as "Practice perps — simulated with live prices, not on-chain." (copy exists).
  **Check:** open SOL Up 1.5x with 20 demo dollars; force a stop with a test price; P/L right to the cent.

**6.2 Real perps on Jupiter Perps (spike first, flag stays off until it passes)**
1. **Spike (Claude, You sign):** get Jupiter's published perps IDL; **VERIFY** program
   `PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu`, JLP pool `5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq`,
   SOL/USDC custody accounts, the position and position-request PDA seeds, and the instruction names
   `createIncreasePositionMarketRequest` / `createDecreasePositionMarketRequest` and the TP/SL request
   instruction, from the IDL itself.
2. Build `packages/chain/jupiter-perps.ts`: increase request (collateral USDC, size = collateral × leverage,
   price slippage bound), decrease request, TP/SL requests; simulate every tx (§13).
3. **You:** open a **$10, 1.5x SOL long** from your phone wallet through `/approve` (one wallet prompt
   for all txs via `signAllTransactions`), wait for Jupiter's keeper to fill (≤ 60 s), then close it.
   **Check:** position PDA filled, then closed; USDC back minus fees; signatures in `docs/evidence.md`.
4. **Pass →** `FEATURE_REAL_PERPS=true`, limits $10–$100 collateral, 1.1–2x, stop-loss always set.
   **Fail or not done by Dec 5 noon →** keep the flag off, say so in the README as roadmap (§2.5 rule).
   Real predictions + practice perps are already a full product for the judges.

---

## Phase 7 — Public pages, the brain record, users (Dec 5–6)

- `/markets/[id]` (rules, sources, odds history, evidence, objection form), `/brain` (calls, Brier vs
  market, calibration), `/learn`, `/family` (seats + codes), legal pages marked "draft, not legal advice".
- chart-card widget; lessons 1/4/6/7 + quiz; leaderboard by nickname.
- `/api/stats` for the landing strip (real counts only).
- **Users (You):** post in the hackathon chat and Solana/PREDICT communities: "learn prediction markets in
  Claude with demo money". Run a 48-hour Learn-mode trading game with a leaderboard. Ask 5 people for
  one sentence of feedback each. This is the "real user" evidence judges and the bounty ask for.

---

## Phase 8 — Hardening and evidence (Dec 7)

- `pnpm lint && pnpm typecheck && pnpm test`; Playwright for `/approve` states (§18.4); MCP golden path in
  both hosts (§18.3); `scripts/smoke-mainnet.ts` with $1 (§18.5); gitleaks clean.
- `docs/evidence.md`: every mainnet + devnet signature (create, swap, resolve, claim, perp open/close),
  market PDAs, traction numbers (learners, trades, pm-AMM volume, creator fees) with the SQL that produced them.
- README for judges (§23): the problem, who it's for, the 3-minute demo, why Solana, what is new
  (all of it, built from Nov 30), open-source parts used, how to run it.
- Competitor check: GitHub search "Perps and Prediction Markets" created ≥ Nov 1; note what they lack.

---

## Phase 9 — Submit (Dec 8, done by 12:00 ET)

1. Record the demo (§22, ≤ 3 min): Learn trade in Claude, the same in ChatGPT, child account can't see
   real money, Real $2 trade approved on phone, settled market evidence, brain record, traction numbers.
2. Upload unlisted to YouTube; link in README.
3. Make the GitHub repo public (MIT), confirm no secrets in history.
4. Submit Project: GitHub + live demo + video; description answers the four judging points; say Nana is
   new and list open-source components; enter the pm-AMM bounty with the "why pm-AMM" section and traction.
5. Leave `TRADING_PAUSED` ready. Keep the authority funded through judging (to 15 Dec): markets must still
   settle and claims must still work while judges try it.

---

## 8. Money budget (mainnet)

| Item | Amount |
|---|---|
| Market rent + fees, not recoverable | ~0.035 SOL each × 3/day × 6 days ≈ **0.65 SOL** (create fewer if SOL is short) |
| Seed liquidity | $25 per market; part comes back after settlement as LP residuals, LVR losses do not |
| Priority fees, resolves, claims | < 0.05 SOL |
| Your test trades | $1–5 predictions, one $10 perp (fees only lost) |
| **Start with** | 0.6–0.8 SOL + $150 USDC in the authority; top up only if traction needs more markets |

## 9. Safety switches and alerts

- `TRADING_PAUSED=true` → every write tool and `/api/pay` stop with a plain message. Test it before Real goes on.
- `FEATURE_REAL_MODE=false` hides Real; `FEATURE_REAL_PERPS=false` hides real perps.
- Alerts (`ALERT_WEBHOOK_URL`): authority SOL < 0.15, keeper heartbeat older than 5 min, settlement failure,
  any `PRICE_MOVED` spike, healthz red.
- The authority key can only create/resolve markets; it never touches user funds. No server key can
  move a user's real money (§13).

## 10. Legal — decide before Real mode is public

Prediction markets and leveraged perps are regulated in many countries (the US by default is geo-blocked).
For the hackathon, keep Real mode to small amounts, adults only, geo-block list on, Terms and Risk notice
marked "draft, not legal advice", and say so in the submission. Get legal advice before any public
launch, and before allowing anyone under 13 even in Learn mode (COPPA/GDPR-K, §4.1).
