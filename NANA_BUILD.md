# NANA — Build File for Claude Code

> **Dec 6:** the hackathon V1 scope is now `docs/PRD.md` (devnet only, hourly markets, chat → link → confirm → settle). Where this file and the PRD differ, the PRD wins for the submission.


> Trade perps and prediction markets on Solana by talking to Claude or ChatGPT.
> Learn with demo money (kids, grandma, anyone). Trade for real with one tap to approve.

This file is the single source of truth. Read all of it before writing code. Follow the
build order in §20. Do not invent APIs: every external API used here was checked on
2026-11-30 against the published package or docs. Items marked **[VERIFY]** must be
confirmed in the Day-1 spike (§19) before code depends on them.

---

## 0. Context

- **Event:** Solana Foundation "Perps and Prediction Markets" hackathon, hackathons.solana.com.
  **Submissions close Tuesday 8 December 2026, 4:00pm ET** (confirmed from the official page, Dec 2).
  Judging runs through 15 December; winners are announced on the site and contacted there for payout.
- **Main-track judging (official):** one question: *could this be a real product that people will
  actually use?* Judges look for (1) a real user and problem, (2) a working end-to-end demo,
  (3) a reason it belongs on Solana, (4) quality of execution. Advice from the page: pick one wedge
  and make it excellent. Nana's wedge: **prediction markets inside the apps people already use**
  (the "Consumer" category), with Learn mode as the on-ramp.
- **Eligibility:** only work built during the hackathon is scored. Nana is a new project. Open-source
  components are allowed if declared (list them in the README: pm-AMM SDK, Glisse, TradingView
  Lightweight Charts, Better Auth, MCP SDKs, wallet-adapter).
- **Submitting:** register, then Submit Project before the deadline. At least one link (GitHub,
  live demo or video; we give all three). Edits allowed until close. One submission per team.
- **Prizes:** Main track pool $50,000 from the Solana Foundation (split not stated on the page).
  Sponsor bounties are judged and paid by each sponsor. Sponsor bounty
  "Best use of the pm-AMM" (PREDICT Spark): $1k investment + Backable raise support.
  Bounty rule: *"The pm-AMM must be a core part of the product, not a side feature or a mock."*
  Bounty judging: **traction (users, trades, volume, fees on the pm-AMM, real on-chain) weighs most**,
  then why pm-AMM beats alternatives, narrative, depth of integration, works end to end,
  standalone potential. Needs public repo + short demo.
- **Free infra:** OrbitFlare RPC Developer plan free for one week (sign up after start,
  open a Discord ticket with account email + hackathon name). Mention OrbitFlare in the
  submission if used.
- **Builder:** solo developer, TypeScript-first. Optimise for a working golden path, not breadth.

---

## 1. Product

### 1.1 One sentence
Nana lets anyone ask Claude or ChatGPT to show, explain, and place prediction-market and
simple perps trades on Solana, with a chart "brain" that explains every trade in plain
language, a free Learn mode with demo money, and a one-tap phone approval for real money.

### 1.2 Users
| User | Mode | What they need |
|---|---|---|
| Kid / student (8–17) | Learn only, locked | Demo money, lessons, a teacher that explains, leaderboard with class/family |
| Grandma / first-timer | Learn, then Real | Plain words, small amounts, "most you can lose" always shown, no jargon |
| Everyday crypto user | Real | Fast trades from chat, honest odds, phone approval |
| Parent / teacher | Admin of a group | Create family/class group, see progress, no real money for kids |

### 1.3 Three ways to trade
1. **Prediction markets** (pm-AMM, binary YES/NO): crypto price markets (auto-settled from
   Pyth) and event markets (sports, news, culture — settled by Nana against a public source
   declared before trading opens). Loss is capped at the stake.
2. **Simple perps**: "Up" or "Down" on SOL / ETH / BTC, leverage 1.1x–2x only, automatic
   stop-loss, "most you can lose" shown in dollars.
   - Learn mode: paper perps engine priced by Pyth (off-chain, clearly labelled "practice").
   - Real mode: Jupiter Perps (mainnet, JLP markets) behind a feature flag **[VERIFY]**.
3. **Learn mode**: demo money on Solana devnet (real pm-AMM devnet transactions with
   worthless mock USDC) + paper perps. No wallet needed. The brain acts as a teacher.

### 1.4 The brain
Deterministic technical analysis computed in code (never by the LLM): trend (EMA 20/50),
RSI 14, ATR 14, realised volatility, Bollinger 20/2, MACD 12/26/9, support/resistance from
pivots. Converts the chart into a model probability for price markets and compares it with
the pm-AMM price (after the 2% fee). Returns structured facts + plain-language lines. The
host model (Claude/ChatGPT) does the talking; Nana supplies facts. Every brain call is logged
and scored later (public track record, Brier score).

### 1.5 Non-goals (do NOT build)
- Our own AMM, exchange, perps engine on-chain, or privacy protocol.
- Autopilot trading for beginners or kids. (Adult autopilot is post-hackathon.)
- User-created markets. Only Nana creates markets.
- Rooq (Robinhood Chain, not Solana). Any non-Solana chain.
- "Private trading" claims. See §12 for what Gloam can and cannot do on Solana.
- Fiat on-ramp, native mobile app, i18n beyond English (post-hackathon).

### 1.6 Hard product rules
- The AI can read and **propose**. It can never sign, never move real money, never raise limits.
- Every real-money trade needs a wallet signature on a page whose summary is rendered by
  Nana's server from the stored intent — never from AI-written text.
- Every quote shows: cost, fee, payout if right, **most you can lose**, when it ends, how it settles.
- Kid accounts can never enter Real mode, link a wallet, or see Real-mode tools.
- Plain language everywhere: short sentences, no unexplained jargon, numbers in dollars.

---

## 2. Verified external facts (do not contradict)

### 2.1 pm-AMM (`@pm-amm/sdk@0.2.0`, MIT)
- `PROGRAM_ID = GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` — **same on devnet and mainnet-beta**.
- Devnet collateral: mock USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 dp).
- Mainnet collateral (LIVE): USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (6 dp).
- Peer deps, single copy each: `@solana/web3.js@^1.98` (**NOT 2.x/3.x**), `@anchor-lang/core@^1.0`,
  `@solana/spl-token@^0.4`. Browser needs a `Buffer` polyfill.
- **Node ESM caveat:** `@anchor-lang/core` is CJS; importing the SDK ESM build under raw Node
  fails on `BN`. Use the CJS build (`require`) on the server, or bundle with tsup.
- Client: `PmAmmClient.readOnly(conn, PROGRAM_ID, USDC)`, `PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC)`.
- Reads: `fetchAllMarkets(443)` (443 = current Market layout), `fetchMarket(pda)`,
  `fetchLpPosition`, `marketPda(id)`, `yesMint(m)`, `noMint(m)`, `marketVault(m)`.
- Market account fields: `authority, marketId, collateralMint, yesMint, noMint, vault, startTs,
  endTs, lZero, reserveYes, reserveNo, lastAccrualTs, cumYesPerShare, cumNoPerShare,
  totalLpShares, resolved, winningSide, name (u8[64]), initialPriceBps, group, unclaimedExcessYes, unclaimedExcessNo`.
- **Market name max 64 bytes** (UTF-8). Store the full question off-chain.
- Create: `send.createMarket({ name, durationSecs, initialPriceBps, depositUsdc })` → `{ marketId, marketPda, signature }`.
  `initialPriceBps` 100..9900 (0 = legacy 50/50).
- Swap: `ix.swap({ signer, market, direction, amountIn, minOutput, creatorAuthority? })` (raw 6-dp units).
  `send.swap(market, direction, amountInMicro, minOutputMicro)`.
  Directions: `usdcToYes | usdcToNo | yesToUsdc | noToUsdc | yesToNo | noToYes`.
- **Fee:** 2% on every USDC↔YES/NO swap (`SWAP_FEE_BPS = 200`), split 50% protocol DAO
  (`4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph`) / **50% market creator (= Nana)**. YES↔NO free.
  `math.estimateSwapOutput` is **fee-unaware** — apply the 2% yourself when computing `minOutput`.
- Resolve: `ix.resolveMarket({ signer, market, side })` — **authority-only, after expiry**.
  Authority = the key that called `initialize_market`. No oracle in the program.
- Claim: `ix.claimWinnings({ signer, market })`. Pair redeem: `ix.redeemPair`.
- **No close-market instruction**; market rent (~0.035 SOL incl. fee) is not recoverable.
- `ix.*` builders do NOT add compute budget or ATAs; `send.*` does. For user-signed
  transactions we use `ix.*` and add `ComputeBudgetProgram.setComputeUnitLimit` (`CU.HEAVY = 1_400_000`
  for swaps/market init, `CU.DEFAULT = 400_000` otherwise) + ATA creation ourselves.
- Math (`@pm-amm/sdk/math`): `priceFromReserves(x, y, lEff)`, `poolValue`, `estimateSwapOutput`,
  `expectedDailyLvr`, `phi`, `capitalPhi`, `phiInv`, `formatPrice`, `formatUsdc`.
  `L_eff = L0 · sqrt(T − t)`. **[VERIFY]** the time unit used for `T − t` in lEff (read
  `doc/api-reference.md` in github.com/sparkfun-labs/pm-amm) before computing prices locally;
  until verified, read price via a dry-run quote or the reference app's helper.
- Errors: `mapAnchorError(err)` → `{ code, name, msg }`. Map these to plain language (§14).
- Full reference for agents: `node_modules/@pm-amm/sdk/llms.txt` — read it before coding.

### 2.2 Gloam (`@gloamtrade/sdk@0.11.0`, subpath `@gloamtrade/sdk/solana`)
- Peer deps: `@heliuslabs/spr@0.9.0-alpha`, `@solana/kit@^8.3`.
- Functions: `solanaKeypairWallet`, `openSolanaAccount({ wallet, index, network: "mainnet"|"devnet", baseUrl, apiKey, store })`,
  `registerSolanaAccount`, `solanaBalances`, `addToSolanaPrivate`, `paySolanaPrivately`,
  `cashOutSolana`, `solanaTxStatus`, `waitForSolanaTx`.
- **What it hides on Solana:** the asset and the amount of a private payment *between two Gloam
  private accounts*. **What it does not hide:** both private accounts are visible; adding money shows
  the wallet it came from (and the amount); a cash out shows destination, asset and amount.
  **Solana does not hide who paid whom.**
- Devnet asset is Circle devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` — **not**
  the pm-AMM mock USDC. They cannot be mixed.
- Gloam endpoints refuse browser pages from other sites → proxy through Nana's server (`baseUrl`).
- Consequence for Nana: see §12. No "private trades" claim anywhere.

### 2.3 MCP + MCP Apps
- Server: `@modelcontextprotocol/server@^2`, `@modelcontextprotocol/node@^2`,
  `@modelcontextprotocol/express@^2`, `zod@^4`. Transport: Streamable HTTP at `/mcp`.
- UI widgets: `@modelcontextprotocol/ext-apps@^2.0` — `registerAppTool`, `registerAppResource`,
  `RESOURCE_MIME_TYPE = "text/html;profile=mcp-app"`, `getUiCapability(clientCapabilities)`.
  Renders inline in **Claude and ChatGPT** (sandboxed iframe). Views use `App` class from
  `@modelcontextprotocol/ext-apps` (React hooks in `/react`).
- Install the official skills in Claude Code before building widgets:
  `/plugin marketplace add modelcontextprotocol/ext-apps` then `/plugin install mcp-apps@modelcontextprotocol-ext-apps`.
- Always return a useful text `content` too — hosts without UI support must still work.
- Auth: OAuth 2.1 for remote MCP (Claude custom connectors and ChatGPT developer mode both
  support it). Use **Better Auth** `better-auth@1.7.x` + `@better-auth/mcp@1.7.x` (read its README
  at install time; follow its MCP OAuth setup exactly).

### 2.4 Pyth
- Since 2026-08-26 **every Benchmarks and Hermes request needs `Authorization: Bearer $PYTH_API_KEY`**.
- **Checked Dec 2 with our key:** Hermes latest ✅, Benchmarks `/v1/updates/price/{ts}` ✅ (response has
  `parsed[]`, publish time exactly at `ts`), TradingView history shim ❌ 404. So: **candles come from
  Coinbase's public API** (`packages/brain/exchanges.ts`); **live prices and settlement use Pyth**.
- **Free fallback without a key:** Pyth's on-chain PriceUpdateV2 accounts (`packages/chain/pyth-onchain.ts`,
  layout verified from `@pythnetwork/pyth-solana-receiver@0.17.0`). SOL updates every ~40 s; BTC and ETH
  only on large moves (51 min and 19 h old when checked), so on-chain alone is not enough to settle BTC/ETH.
- ~~Candles~~ (404 now): `GET https://benchmarks.pyth.network/v1/shims/tradingview/history?symbol=Crypto.SOL/USD&resolution=60&from=<unix>&to=<unix>`
  (resolutions 1, 5, 15, 60, 1D). Response TradingView format `{ s, t[], o[], h[], l[], c[], v[] }`.
- Price at a timestamp (for settlement evidence): `GET https://benchmarks.pyth.network/v1/updates/price/{timestamp}?ids[]=<feedId>`.
- Live price: Hermes `GET https://hermes.pyth.network/v2/updates/price/latest?ids[]=<feedId>` (or `@pythnetwork/hermes-client@3.1`).
- Feed IDs **[VERIFY against Pyth's price feed list]**:
  - SOL/USD `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`
  - BTC/USD `0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43`
  - ETH/USD `0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace`
- Always check `conf/price` (confidence); refuse to settle if conf > 0.5% of price — retry later.

### 2.5 Jupiter Perps (Real-mode perps, feature flag `FEATURE_REAL_PERPS`)
- Mainnet only. JLP markets SOL, ETH, BTC against the JLP pool, one position per asset per direction.
- Minimums (Jupiter docs): JLP markets require **≥ $10 collateral and ≥ 1.1x leverage**.
- Execution: request-fulfilment — the user's transaction creates a position request; Jupiter's
  keeper fulfils it in a second transaction. Also a single-transaction path the keeper co-signs.
- TP/SL available on SOL/ETH/BTC (not on Beta markets; disabled at ≥150x).
- Stop loss is **not guaranteed**; liquidation takes all remaining collateral.
- **[VERIFY]** program ID `PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu`, JLP pool
  `5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq`, custody accounts, instruction names
  (`createIncreasePositionMarketRequest`, `createDecreasePositionMarketRequest`, TP/SL request
  instructions) from Jupiter's published IDL. References: `@jup-ag/perpetuals-sdk@0.1.4` (thin),
  github.com/julianfssen/jupiter-perps-anchor-idl-parsing, github.com/diaorui/jupiter-perps-mcp.
- If the Day-1 spike cannot open and close a $10 1.5x SOL position on mainnet, keep
  `FEATURE_REAL_PERPS=false`: Real mode shows predictions only; Learn mode keeps paper perps.

### 2.6 Solana Pay Transaction Requests (real-mode approval)
- Link `solana:https://<APP>/api/pay/<intentId>`; wallet does `GET` (label + icon) then
  `POST { account }`; server returns `{ transaction: base64, message }`; wallet signs and sends.
- Works by QR on desktop and by tap on phone (Phantom, Solflare, Backpack).
- Add a unique `reference` pubkey (read-only, non-signer key) to the transaction to find it on-chain
  with `getSignaturesForAddress(reference)`.

---

## 3. Architecture

```
 Claude / ChatGPT ──(MCP over HTTPS, OAuth)──► apps/server  (/mcp, tools + MCP Apps widgets)
        │                                         │
        │ shows widget (iframe)                   ├── packages/core   (intents, limits, quotes, modes)
        │                                         ├── packages/brain  (indicators, probabilities, lessons)
 user taps "Approve" ──► apps/web /approve/[id] ──┤── packages/chain  (pm-AMM, Jupiter, tx builders, Solana Pay)
        or Solana Pay ──► apps/server /api/pay/*  ├── packages/db     (Postgres + Drizzle)
                                                  └── Redis (locks, rate limits, idempotency)
 apps/keeper (cron + loops): market factory, Pyth settlement, event resolution, paper-perps ticks,
                             real-trade confirmation watcher, brain scoring, alerts
 Solana: mainnet-beta (Real) + devnet (Learn). RPC: OrbitFlare/Helius, fallback public.
```

### 3.1 Stack (pin these)
- Node 22 LTS, pnpm 9, Turborepo, TypeScript 5.6 strict.
- Server: Express 5 via `@modelcontextprotocol/express`, zod 4, pino logs.
- Web: Next.js 16 (App Router), Tailwind 4, `@solana/wallet-adapter-react` (Phantom, Solflare, Backpack).
- Widgets: Vite + React 19 → single-file HTML per view (`vite-plugin-singlefile`), served as MCP App resources.
- DB: Postgres 16 (Neon or Supabase) + `drizzle-orm@0.45` + `postgres@4`. Redis (Upstash).
- Solana: `@solana/web3.js@1.98.x` (pinned — pm-AMM peer), `@anchor-lang/core@1.x`, `@solana/spl-token@0.4.x`,
  `@pm-amm/sdk@0.2.0`. Gloam needs `@solana/kit@8` — isolate Gloam code in `packages/chain/src/gloam/` only.
- Indicators: hand-rolled in `packages/brain` (tested), `technicalindicators@3.1` only as a test oracle.
- Tests: Vitest, Playwright, MCP Inspector (`npx @modelcontextprotocol/inspector`).
- Hosting: server + keeper on Railway or Fly (long-running); web on Vercel. Domain `nana.trade` (placeholder — use `APP_URL`).

### 3.2 Repository layout
```
nana/
├─ CLAUDE.md                      # short pointer to this file + coding rules (§21)
├─ NANA_BUILD.md                  # this file
├─ README.md                      # judge-facing (§23)
├─ .env.example                   # every variable in §17, no values
├─ package.json / pnpm-workspace.yaml / turbo.json / tsconfig.base.json
├─ apps/
│  ├─ server/                     # MCP server + REST + Solana Pay endpoints
│  │  ├─ src/index.ts             # express app, /mcp, /api/*, /healthz
│  │  ├─ src/mcp/server.ts        # McpServer, registers tools + resources
│  │  ├─ src/mcp/tools/*.ts       # one file per tool (§8)
│  │  ├─ src/mcp/resources.ts     # registerAppResource for each widget
│  │  ├─ src/auth/                # Better Auth + MCP OAuth
│  │  ├─ src/api/pay.ts           # Solana Pay GET/POST
│  │  ├─ src/api/intents.ts       # approval page data + status
│  │  ├─ src/api/gloam-proxy.ts   # flagged
│  │  └─ src/api/admin.ts         # market authoring, resolution (admin role)
│  ├─ web/                        # Next.js
│  │  ├─ app/page.tsx             # landing: "Add Nana to Claude / ChatGPT"
│  │  ├─ app/connect/page.tsx     # step-by-step connector setup with screenshots
│  │  ├─ app/approve/[id]/page.tsx# canonical trade summary + wallet sign
│  │  ├─ app/markets/[id]/page.tsx# public market page, rules, evidence
│  │  ├─ app/brain/page.tsx       # public track record
│  │  ├─ app/learn/page.tsx       # lessons index, leaderboard
│  │  ├─ app/family/page.tsx      # parent/teacher console
│  │  ├─ app/admin/*              # market authoring + resolution queue
│  │  ├─ app/legal/{terms,privacy,risk}/page.tsx
│  │  └─ app/sign-in/*            # Better Auth UI (email OTP, magic link, guest)
│  ├─ widgets/                    # MCP Apps views (one HTML each)
│  │  ├─ market-card/  chart-card/  quote-card/  portfolio-card/
│  │  ├─ lesson-card/  leaderboard-card/  receipt-card/
│  └─ keeper/
│     ├─ src/jobs/market-factory.ts
│     ├─ src/jobs/settle-price-markets.ts
│     ├─ src/jobs/resolve-event-markets.ts
│     ├─ src/jobs/paper-perps-tick.ts
│     ├─ src/jobs/confirm-real-trades.ts
│     ├─ src/jobs/score-brain.ts
│     ├─ src/jobs/learn-treasury.ts
│     └─ src/jobs/alerts.ts
├─ packages/
│  ├─ core/       # domain: users, modes, limits, intents, quotes, copy
│  ├─ brain/      # indicators, probability, advice, lessons content
│  ├─ chain/      # pmamm/, jupiter/, solanapay/, gloam/, rpc.ts, keys.ts
│  ├─ db/         # schema.ts, migrations/, seed.ts
│  ├─ copy/       # every user-facing string (plain language, reviewed)
│  └─ config/     # env parsing (zod), feature flags, constants
└─ scripts/
   ├─ spike-*.ts  # Day-1 spikes (§19), kept in repo as evidence
   ├─ create-markets.ts, fund-learn-treasury.ts, smoke-mainnet.ts
```

---

## 4. Modes and accounts

### 4.1 Account types
| Type | How created | Real mode | Wallet link | Data collected |
|---|---|---|---|---|
| `guest` | OAuth sign-in "Continue as guest" | No | No | random id, nickname |
| `learner_child` | Joined via a parent/teacher group code; created by the adult | **Never** | **Never** | nickname, avatar emoji, group id. No email, no birthday, no real name |
| `adult` | Email OTP / magic link sign-in | Yes after gate | Yes | email, nickname, wallet pubkey, country (from IP header), 18+ attestation |
| `admin` | adult + role flag | Yes | Yes | — |

- Child data rules: collect nothing that identifies a child. Group adults create child seats
  (nickname only) and get a one-time join code per seat. The child signs into the connector with
  that code. This keeps Nana out of collecting personal data from children. Legal review before
  any public launch to under-13s (COPPA/GDPR-K).
- Real-mode gate (adult): accept Terms + Risk notice, confirm 18+, country not in
  `GEO_BLOCKED_COUNTRIES` (env, ISO-3166 list; default includes US — prediction markets and
  perps are regulated there; legal review required), set a daily cap (default $20, max $500).

### 4.2 Mode resolution per request
- `learner_child` → always `learn`; real tools are **not even listed** for this session.
- Others → `mode` argument on tools; default `learn` until the Real gate is complete.
- Every tool response states the mode at the top: "🧪 Learn mode — demo money" or "💵 Real money".

### 4.3 Limits (server-enforced in `packages/core/limits.ts`)
| Limit | Learn | Real default | Real max |
|---|---|---|---|
| Per prediction trade | 100 demo USDC | $10 | $100 |
| Per perps position collateral | 100 demo | $10 (Jupiter min) | $100 |
| Perps leverage | 1.1–2x | 1.1–2x | 2x |
| Daily spend (sum of buys + collateral) | 500 demo | $20 | $500 |
| Open positions | 20 | 10 | 10 |
| Pending intents | — | 3 | 3 |
- Lowering a limit: instant via tool. **Raising a limit: only on the web settings page with a
  wallet signature, and takes effect after 24 hours.** The AI can never raise a limit.
- Self-exclusion: settings page, 7 / 30 / 180 days; blocks Real mode immediately.

---

## 5. Markets

### 5.1 Market catalogue
Same catalogue exists in Learn (devnet) and Real (mainnet) so lessons transfer.
1. **Daily price ladders** (auto, keeper): for SOL, BTC, ETH — "Will SOL be above $K at 16:00 UTC tomorrow?"
   Strikes: spot rounded to a clean step × {0.95, 1.00, 1.05}. Step: SOL $1, ETH $25, BTC $500.
   Created daily at 16:05 UTC, end 24h later. Seed price `initialPriceBps` = brain model probability
   (clamped 500..9500). Liquidity: Learn 200 mock USDC; Real `REAL_SEED_USDC_PER_MARKET` (default $25).
2. **Weekly price markets**: "Will BTC be above $K on Friday 16:00 UTC?" One strike each, created Monday.
3. **Event markets** (admin-authored, max `MAX_LIVE_EVENT_MARKETS` = 6 Real / 20 Learn): sports, news,
   culture. Each has a full spec (§5.2). Prefer events that resolve inside the demo window
   (Dec 1–5) so judges can see settlements.
- Budget control: Real mode creates at most `MAX_REAL_MARKETS_PER_DAY` (default 4). Each costs
  ~0.035 SOL rent+fees (unrecoverable) + seed liquidity (subject to LVR; partly returned via dC_t accrual).

### 5.2 Market spec (stored in `markets` table, shown verbatim on the market page)
```ts
type MarketSpec = {
  id: string;                    // nana id, e.g. "sol-above-140-20261203"
  network: "devnet" | "mainnet";
  kind: "price" | "event";
  category: "crypto" | "sports" | "news" | "culture";
  question: string;              // full question, ≤ 140 chars
  onchainName: string;           // ≤ 64 bytes, e.g. "SOL>140 @2026-12-03T16:00Z"
  yesMeans: string;              // plain words
  noMeans: string;
  closesAt: string;              // ISO; trading stops at pm-AMM end_ts
  resolveAfter: string;          // ISO; ≥ closesAt
  // price markets
  pythFeedId?: string; asset?: "SOL"|"BTC"|"ETH"; strike?: number; comparator?: ">" | ">=";
  // event markets
  sources?: { name: string; url: string }[];   // official result source first
  ambiguityRule: "resolves_no";  // pm-AMM binary has no void; if unclear by resolveAfter+72h → NO
  createdBy: string; marketPda: string; marketId: number; createSig: string;
};
```
Rules text template (copy package): "YES wins if {yesMeans}. NO wins if {noMeans}. Nana checks
{sources} after {resolveAfter}. If it is still unclear 72 hours later, NO wins. This rule was
fixed before trading started."

### 5.3 Settlement
- **Price markets (keeper, automatic):** at `resolveAfter`, fetch Pyth Benchmarks price at exactly
  `closesAt` for the feed; check confidence; decide side; store evidence JSON (feed id, publish time,
  price, conf, expo, raw response hash); call `resolveMarket` with the authority key; store tx sig.
- **Event markets (admin, two-step):** keeper puts the market in `resolution_queue` at `resolveAfter`.
  Admin opens `/admin/resolve/[id]`, enters outcome + evidence URL; server stores an archive snapshot
  link (web.archive.org save URL) and screenshot hash; status `proposed`. After
  `EVENT_OBJECTION_WINDOW_MIN` (default 60) with no objection, keeper resolves on-chain.
  Objections: a public form on the market page (logged, admin must answer before resolving).
- After resolution: keeper notifies users with positions (in-app + next tool call shows
  "You won $X — say 'claim my winnings'"). Learn mode auto-claims for the user.
- Honesty line on every market page: "Nana is the settler for this market. Here is the evidence."

### 5.4 Keys (separate keypairs, never reused)
| Key | Network | Purpose | Funding |
|---|---|---|---|
| `LEARN_TREASURY_KEY` | devnet | holds mock USDC + SOL, funds demo wallets | faucet |
| `LEARN_AUTHORITY_KEY` | devnet | creates + resolves Learn markets | faucet SOL |
| `REAL_AUTHORITY_KEY` | mainnet | creates + resolves Real markets (= fee recipient as creator) | ≤ 0.5 SOL + seed USDC |
| `DEMO_WALLET_MASTER_SEED` | devnet | derives one demo keypair per user (HD path m/44'/501'/{n}'/0') | from treasury |
- Production hardening (post-hackathon): Real authority → Squads multisig or KMS signer.

---

## 6. The brain (`packages/brain`)

### 6.1 Data
- Candles from Pyth Benchmarks (§2.4), cached in Redis per (symbol, resolution) for 60 s.
- Timeframes: `1h` (resolution 60, 500 bars), `4h` (aggregate 60→240), `1d` (resolution 1D, 365 bars).
- Reject analysis if fewer than 60 bars or last bar older than 2× resolution → "Chart data is late, try again soon."

### 6.2 Indicators (pure functions, unit-tested against `technicalindicators`)
- `ema(n)`, `sma(n)`, `rsi(14)` (Wilder), `atr(14)` (Wilder), `bollinger(20, 2)`, `macd(12, 26, 9)`,
  `logReturns`, `realisedVol` (EWMA λ = 0.94, annualised with √(bars per year)),
  `pivots(left=3, right=3)` → support/resistance = 3 nearest swing lows/highs clustered within 0.5×ATR.
- Trend label: `up` if close > EMA20 > EMA50 and EMA50 slope > 0; `down` mirrored; else `sideways`.
- Momentum label from RSI: <30 "oversold", >70 "overbought", else "normal".

### 6.3 Probability for price markets
Drift-neutral lognormal:
```
τ = hours to close / (24·365)
σ = realisedVol (annualised), floored at 0.2, capped at 3.0
p_above = Φ( (ln(S/K) − σ²τ/2) / (σ√τ) )
```
- Optional trend tilt: add μ = ±0.5·σ only if trend is `up`/`down` AND |MACD hist| rising for 3 bars;
  cap the tilt effect at ±5 percentage points. Expose whether tilt was applied.
- Market price: YES price from pm-AMM state. **Effective cost per YES share** = price / 0.98
  (fee). Edge = p_model − effective cost (for YES) or (1 − p_model) − effective NO cost.
- Verdict: edge ≥ +5pp → "looks cheap"; ≤ −5pp → "looks expensive"; else "fair price".
  Never "you will win". Always add: "The chart can't see news."
- Event markets: no chart verdict. Return market odds, liquidity, time left, settlement source,
  and "Nana has no chart for this — it's your call."

### 6.4 Simple-perps guidance
- Suggested direction = trend label (sideways → "no clear direction, practice small or skip").
- Stop-loss distance = 1.5 × ATR(14) from entry; take-profit = 2 × stop distance (shown, optional).
- Max loss in dollars = collateral × leverage × stop distance% + fees, capped at collateral.
- Liquidation price computed and shown; refuse if stop is not at least 1×ATR before liquidation.

### 6.5 Output contract (`BrainReport`)
```ts
type BrainReport = {
  asset: "SOL"|"BTC"|"ETH"; timeframe: "1h"|"4h"|"1d"; asOf: string; price: number;
  trend: "up"|"down"|"sideways"; rsi: number; momentum: "oversold"|"normal"|"overbought";
  atr: number; volAnnual: number; supports: number[]; resistances: number[];
  macd: { line: number; signal: number; hist: number };
  market?: { marketId: string; strike: number; closesAt: string; marketYes: number;
             modelYes: number; effectiveYesCost: number; edgePp: number;
             verdict: "looks_cheap"|"fair"|"looks_expensive"; tiltApplied: boolean };
  perps?: { direction: "up"|"down"|"none"; stopPrice: number; takeProfit: number;
            liqPrice: number; maxLossUsd: number };
  plain: string[];       // 3–6 short sentences, reading age ~10
  teach?: string[];      // Learn mode: 1–3 "what this means" lines
  disclaimer: "This is a chart guide, not a promise. Charts can't see news.";
  callId: string;        // logged for scoring
};
```

### 6.6 Track record
- Every `BrainReport` with a `market` is logged. After settlement: Brier score per call
  `(modelYes − outcome)²`, plus the market's own Brier `(marketYes − outcome)²`.
- Public page `/brain`: calls count, Brier (brain vs market), calibration buckets (10 bins), last 50 calls.
- Tool `get_brain_track_record` returns the same summary. Honest: if the brain is worse than the market, say so.

### 6.7 Lessons (Learn mode content, `packages/brain/lessons/*.md`)
12 lessons, each ≤ 150 words + 3 quiz questions (one correct answer each, with explanation):
1 What is a prediction market · 2 What the price means (60¢ = 60%) · 3 Fees and why they matter ·
4 Most you can lose · 5 What is a perp · 6 Leverage, simply · 7 Stop-loss and liquidation ·
8 Reading a trend (EMA) · 9 RSI: running too hot or too cold · 10 Volatility (ATR) ·
11 Why charts can't see news · 12 Sizing: never bet what you need.
Lesson unlocks: lesson 6 required before any perps trade in Learn mode; lessons 1, 4, 7 required
before the Real-mode gate for adults (skippable with "I know this" + 3/3 quiz).

---

## 7. Trade flows

### 7.1 Learn mode — prediction (no wallet)
1. Tool `place_prediction(mode:"learn")` → server checks limits, gets quote, computes
   `minOutput = quoteOut × (1 − LEARN_SLIPPAGE_BPS/10000)` (default 100 bps) after the 2% fee.
2. Server derives the user's demo keypair, builds `ix.swap` + CU limit + ATA, signs, sends to devnet,
   confirms (`confirmed`), records trade.
3. Returns receipt widget: what you bought, shares, price, fee, explorer link (devnet), lesson tip.
- Demo balance: new learner gets `LEARN_START_USDC` (default 1000 mock USDC) + 0.05 devnet SOL
  from the treasury. `get_learn_money` tops up to 1000 once per day.
- If devnet RPC fails: retry 3× with backoff; then return "Practice network is busy" and do not record.

### 7.2 Learn mode — paper perps
- Position stored in DB: entry = Pyth price at open; size = collateral × leverage; stop/tp from brain.
- Keeper ticks every 15 s: mark price from Hermes; close at stop/tp; liquidate if equity ≤ 1% of size;
  hourly borrow fee 0.01% of size (labelled "practice fee, similar to real perps").
- Always labelled "Practice perps — simulated with live prices, not on-chain."

### 7.3 Real mode — prediction (one tap)
1. `place_prediction(mode:"real")` → server validates gate, limits, market open, amount ≥ $1.
2. Creates `intent` (status `pending`, expires 10 min): user id, market, side, amountIn (micro),
   quoted output, `minOutput` (slippage `REAL_SLIPPAGE_BPS`, default 150), `reference` pubkey,
   idempotency key (hash of user+params+minute).
3. Returns quote widget with **Approve** button (`APP_URL/approve/<id>`) and QR
   (`solana:APP_URL/api/pay/<id>`). Text fallback includes the link.
4. Wallet opens link:
   - Solana Pay: `POST /api/pay/<id> { account }` → server re-checks intent (not expired, not used),
     **re-quotes**; if new output < `minOutput` → returns error message "Price moved, ask Nana again."
     Builds tx: CU limit, create ATAs, `ix.swap` (signer = account), add `reference` key, recent blockhash;
     **simulates**; returns base64 + message "Buy YES $5 · SOL above $140 · ends Wed 16:00 UTC".
   - Web approval page: same server endpoint used via wallet-adapter `signAndSendTransaction`.
   - First time: the account becomes the user's linked wallet. Later: if `account` ≠ linked wallet,
     refuse ("Use the wallet you linked") unless user re-links on the settings page.
5. Keeper `confirm-real-trades` polls `getSignaturesForAddress(reference)`; on confirmation parses
   token balance deltas, records fill, marks intent `filled`; on expiry marks `expired`.
6. Next tool call (or `get_trade_status`) shows the receipt.

### 7.4 Real mode — simple perps (flag `FEATURE_REAL_PERPS`)
- Same intent pattern. Tx = Jupiter increase-position request (market order) with collateral USDC,
  size = collateral × leverage, side long/short, slippage price bound, plus TP/SL request
  instructions in the same or a following approval (if two transactions are needed, the approval
  page signs them in order with one wallet prompt via `signAllTransactions`).
- Keeper watches the position PDA for fulfilment by Jupiter's keeper; shows status
  "waiting for Jupiter…" ≤ 60 s; on failure/expiry, the request is refunded by Jupiter — show that.
- Close: `close_position` → intent → decrease-position request.

### 7.5 Claiming
- Real: `claim_winnings` → intent → `ix.claimWinnings` per resolved market with balance
  (batch up to 4 per tx). Learn: automatic.

### 7.6 Intent state machine
`pending → approved(sig submitted) → filled | failed` ; `pending → expired | cancelled`.
One intent can produce at most one transaction. Re-POST of a used intent returns 409 with status.

---

## 8. MCP server — tools (exact contracts)

Server name `nana`, version from package.json. Instructions string (returned in `initialize`):
> "Nana helps people trade prediction markets and simple perps on Solana. Always show the mode
> (Learn = demo money, Real = real money). Use Nana's numbers exactly; never invent prices or odds.
> Explain in plain, short sentences. For real money, Nana gives an approval link — the person must
> tap it and approve in their wallet. Never tell users a real trade is done until get_trade_status
> says filled. Chart analysis is a guide, not a promise. If the user seems to be a child, keep
> to Learn mode."

General rules for every tool:
- zod input schemas with `.describe()` on every field; strict (unknown keys rejected).
- Annotations: `readOnlyHint` for reads; `destructiveHint:false`, `openWorldHint:true` for writes.
- Return `content` (plain text, ≤ 1200 chars, starts with the mode banner) **and** `structuredContent`
  (typed object) **and** `_meta` UI link for the widget where listed.
- Never include raw user-provided or web text in descriptions. Market text comes from our DB only.
- Errors → `isError: true` with a plain-language message from `packages/copy` + an `errorCode`.
- Rate limit per user: 60 tool calls / 5 min; writes 10 / 5 min.

| # | Tool | Input | Output (structured) | Widget |
|---|---|---|---|---|
| 1 | `nana_start` | — | account type, mode, balances (learn/real), linked wallet?, lessons done, next suggested step | portfolio-card |
| 2 | `list_markets` | `mode`, `category?` (crypto/sports/news/culture/all), `status?` (open/closing_soon/resolved), `limit?` ≤ 20 | `MarketSummary[]` {id, question, yesPct, closesAt, category, volume24h, settlesBy} | market-card (list) |
| 3 | `get_market` | `market_id`, `mode` | full spec, odds, liquidity, your position, rules text, evidence (if resolved) | market-card |
| 4 | `analyze_chart` | `asset` (SOL/BTC/ETH), `timeframe` (1h/4h/1d), `market_id?`, `perps_direction?` | `BrainReport` | chart-card |
| 5 | `get_quote` | `kind` ("prediction"/"perp"), prediction: `market_id, side, amount_usd`; perp: `asset, direction, collateral_usd, leverage` | cost, fee, shares/size, payout-if-right, max loss, liq price, stop, expires | quote-card |
| 6 | `place_prediction` | `market_id, side, amount_usd, mode, max_price_cents?` | learn: receipt; real: intent {id, approveUrl, solanaPayUrl, expiresAt, summary} | quote-card / receipt-card |
| 7 | `open_perp` | `asset, direction, collateral_usd, leverage (1.1–2), mode, use_brain_stop (default true)` | learn: position; real: intent | quote-card / receipt-card |
| 8 | `close_position` | `position_id, mode` | learn: result; real: intent | receipt-card |
| 9 | `claim_winnings` | `mode, market_id?` | learn: n/a (auto) message; real: intent | receipt-card |
| 10 | `get_portfolio` | `mode` | balances, open positions (with live P/L), pending intents, today's spend vs cap | portfolio-card |
| 11 | `get_trade_status` | `trade_id` | status, sig, explorer url, fill details | receipt-card |
| 12 | `get_brain_track_record` | — | summary §6.6 | chart-card (mode: record) |
| 13 | `list_lessons` / `get_lesson` | `lesson_id?` | lesson text + quiz (answers withheld until answered) | lesson-card |
| 14 | `answer_quiz` | `lesson_id, question_id, choice` | correct?, explanation, progress | lesson-card |
| 15 | `get_learn_money` | — | new demo balance or "come back tomorrow" | portfolio-card |
| 16 | `get_leaderboard` | `group_code?` | ranks by demo P/L % and lessons, nicknames only | leaderboard-card |
| 17 | `join_group` | `code` | group name, role | — |
| 18 | `set_limits` | `daily_cap_usd` (can only LOWER) | new cap; if higher requested → link to settings page | — |
| 19 | `real_mode_setup` | — | checklist + link to gate page (terms, 18+, country, cap, wallet) | — |
| 20 | `cancel_intent` | `intent_id` | cancelled | — |
| 21 | `private_balance` (flag) | — | Gloam private balance (adult, real) | — |
| 22 | `private_send` (flag) | `to_gloam_address, amount_usd` | intent → approval page (browser-side Gloam) | — |

- Child sessions list only: 1, 2, 3, 4, 5, 6/7/8 (learn only — `mode` fixed), 10, 11, 12, 13, 14, 15, 16, 17.
- Quotes and intents always echo the exact numbers the approval page will show.

### 8.1 Widgets (MCP Apps views, `apps/widgets`)
Shared design: calm, high contrast, large tap targets (≥ 44 px), dyslexia-friendly font (Atkinson
Hyperlegible), mode banner colour (Learn = green "🧪 Practice", Real = blue "💵 Real money"),
dark/light via host styles hook. No external network calls from views except our API origin (CSP).
- **market-card**: question, big YES % bar, closes in, "settles by", buttons Yes / No / Explain (call tools via host).
- **chart-card**: candlestick (lightweight-charts 5, bundled) with EMA20/50, support/resistance lines,
  strike line if market; verdict chip; plain lines; "not a promise" footer.
- **quote-card**: summary table (pay, fee, get if right, most you can lose, ends, settles by),
  Approve button + QR for real; "Do it" for learn; countdown to expiry.
- **receipt-card**: done/pending/failed, explorer link, "what happens next".
- **portfolio-card**, **lesson-card** (one question at a time), **leaderboard-card**.
- Every view must work at 320 px width and inside both Claude and ChatGPT; test both (§18).

---

## 9. Web app pages (`apps/web`)
- `/` landing: hero "Ask. Learn. Trade.", 3 cards (Predictions, Simple perps, Learn mode),
  buttons "Add to Claude" / "Add to ChatGPT" → `/connect`. Live stats strip (markets, trades, learners).
- `/connect`: exact steps for each host (connector URL `APP_URL/mcp`, sign-in, first prompt
  "Hi Nana, teach me with demo money"). Screenshots captured Dec 5, once the production URL is live.
- `/approve/[id]`: server-rendered canonical summary from DB; wallet connect; Approve (signs the
  server-built tx); states: expired, used, price moved, success (with explorer link), error.
  Also shows the QR for desktop → phone. No AI text on this page.
- `/markets/[id]`: question, rules, sources, odds history chart, evidence after settlement, objection form.
- `/brain`: track record (§6.6).
- `/learn`: lessons, leaderboard; `/family`: create group, child seats + codes, see children's progress
  (demo P/L, lessons), remove seats.
- `/settings`: limits (raise with signature + 24h delay), self-exclusion, linked wallet, delete account.
- `/real-setup`: the Real gate.
- `/admin/markets/new`, `/admin/resolve/[id]`, `/admin/health`: admin only.
- `/legal/terms`, `/legal/privacy`, `/legal/risk`: written in plain language; mark "draft, not legal advice"
  until reviewed.

---

## 10. Data model (`packages/db/schema.ts`, Drizzle, Postgres)
```
users(id uuid pk, type enum[guest,learner_child,adult,admin], nickname, email null, created_at,
      real_gate_at null, country null, age_attested bool, self_excluded_until null, deleted_at null)
groups(id, name, owner_user_id, kind enum[family,class], created_at)
group_members(group_id, user_id, role enum[owner,member], seat_code_hash null, joined_at)
wallets(id, user_id, network enum[devnet,mainnet], pubkey, kind enum[demo,linked], derivation_index null, created_at)
limits(user_id pk, daily_cap_usd, pending_cap_usd null, pending_cap_effective_at null, updated_at)
markets(id text pk, network, kind, category, question, onchain_name, yes_means, no_means,
        closes_at, resolve_after, pyth_feed_id null, asset null, strike numeric null, comparator null,
        sources jsonb, ambiguity_rule, market_pda, market_id bigint, create_sig, seed_usdc numeric,
        status enum[open,closed,proposed,resolved], outcome enum[yes,no] null,
        evidence jsonb null, resolve_sig null, created_at)
intents(id uuid pk, user_id, kind enum[prediction_buy,prediction_sell,perp_open,perp_close,claim,private_send],
        network, params jsonb, quote jsonb, min_output bigint null, reference pubkey, idem_key unique,
        status enum[pending,approved,filled,failed,expired,cancelled], tx_sig null, error null,
        expires_at, created_at, updated_at)
trades(id uuid pk, user_id, mode enum[learn,real], market_id null, intent_id null, side, usdc_in bigint,
       shares_out bigint, fee bigint, price numeric, tx_sig, created_at)
paper_positions(id, user_id, asset, direction, collateral numeric, leverage numeric, entry numeric,
       stop numeric, tp numeric null, liq numeric, status enum[open,closed,liquidated], exit numeric null,
       pnl numeric null, opened_at, closed_at null)
real_perp_positions(id, user_id, asset, direction, position_pda, request_pda, collateral, leverage, status, tx_sigs jsonb, ...)
brain_calls(id, user_id null, asset, timeframe, market_id null, model_yes numeric null, market_yes numeric null,
            report jsonb, outcome numeric null, brier_model null, brier_market null, created_at)
lessons_progress(user_id, lesson_id, completed_at null, quiz jsonb)
learn_topups(user_id, day date, amount, tx_sig)
objections(id, market_id, contact null, text, created_at, answered_at null, answer null)
audit_log(id, actor_user_id null, action, target, data jsonb, created_at)   -- append-only
```
Indexes: intents(user_id,status), intents(reference), trades(user_id,created_at), markets(network,status,closes_at),
brain_calls(market_id). All money in integer micro-units (bigint) in DB; convert only at the edges.

---

## 11. Server endpoints (non-MCP)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/healthz` | none | db, redis, rpc devnet, rpc mainnet, pyth, keeper heartbeat |
| GET/POST | `/mcp` | OAuth bearer | MCP Streamable HTTP |
| * | `/api/auth/*` | — | Better Auth (+ MCP OAuth metadata at `/.well-known/oauth-*`) |
| GET | `/api/pay/:id` | none | Solana Pay label `{ label: "Nana", icon }` |
| POST | `/api/pay/:id` | none (intent id is unguessable uuid v4 + expiry) | build tx (§7.3) |
| GET | `/api/intents/:id` | session or intent id | canonical summary for approval page |
| POST | `/api/intents/:id/submitted` | session | page reports sig (keeper still verifies on-chain) |
| GET | `/api/markets`, `/api/markets/:id` | none | public market data |
| GET | `/api/brain/record` | none | track record |
| POST | `/api/markets/:id/objection` | none, captcha | objection |
| * | `/api/gloam/*` | session (adult) | flagged Gloam proxy (allow-list paths only) |
| * | `/api/admin/*` | admin | authoring, resolve, pause |
Global kill switch: `TRADING_PAUSED=true` → all write tools and pay endpoints return "Trading is paused for safety."

---

## 12. Private mode (flag `FEATURE_GLOAM`, default OFF, adults + Real only)
What the verified Gloam SDK can honestly offer on Solana:
- **Private balance:** user adds USDC from their wallet into their Gloam private account
  (`addToSolanaPrivate` — visible: wallet, asset, amount).
- **Private send to family/friends:** `paySolanaPrivately` to another registered Gloam account
  hides the asset and amount (both accounts visible).
- **Cash out** back to the wallet (visible: destination, asset, amount).
Implementation: all Gloam calls run **in the user's browser** on `/private` (keys derive from the
user's wallet signature; Nana never holds them), with `baseUrl = APP_URL/api/gloam` (server proxy,
allow-listed paths). Use `network: "mainnet"`. Copy shown before use (exact):
> "Private mode hides how much you send to another Nana private account. It does not hide that you
> added money, where you cash out, or your trades. Solana does not hide who paid whom."
Do NOT market this as private trading. Roadmap (post-hackathon): private perps on Arcium (MPC,
mainnet alpha) or MagicBlock Private Ephemeral Rollups (Intel TDX TEEs).
Cut rule: if not working end to end by Dec 5 noon, leave the flag off and mention it as roadmap.

---

## 13. Security
- **No AI signing.** Server never holds a key that can move a user's real funds. Real keys held by
  Nana (authority) can only create/resolve markets and seed liquidity.
- **Canonical summaries:** approval page + Solana Pay `message` come from the stored intent.
- **Simulation:** every server-built tx is simulated; refuse if simulation fails or if token deltas
  differ from the quote beyond slippage.
- **Account binding:** POST `account` must equal linked wallet (after first link).
- **Replay:** intent single-use, 10-min expiry, recent blockhash; idempotency key prevents duplicates.
- **Limits:** server-side only; AI-facing tool can only lower caps.
- **Prompt injection:** tool outputs never include instructions; market text authored by admins;
  sanitize nicknames (letters, numbers, emoji, ≤ 20 chars; profanity filter); never echo URLs from users.
- **Child safety:** child sessions get a reduced tool list (§8); no free-text fields stored for kids
  except nickname; leaderboard shows nicknames only; no chat between users.
- **Secrets:** env only, never logged; pino redaction for `*key*`, `authorization`, `secret`, seed.
  `.env*` in `.gitignore`; gitleaks in CI.
- **HTTP:** helmet, CORS allow-list (`APP_URL`, host widget origins as required by MCP Apps),
  CSP on web + widgets, HSTS, rate limits (Redis sliding window), body size 64 kB.
- **Keys at rest:** demo wallets derived from `DEMO_WALLET_MASTER_SEED` (devnet only). Real authority
  key: env on server for the hackathon; hot balance ≤ 0.5 SOL + seed budget; alert if balance < 0.1 SOL.
- **Admin:** role check + audit_log for every admin action; resolution requires evidence URL.
- **Dependency hygiene:** `pnpm audit` in CI; pin exact versions for Solana packages.

---

## 14. Error copy (plain language, `packages/copy/errors.ts`)
| Code | Message |
|---|---|
| `SlippageExceeded` / price moved | "The price moved while you were deciding. Ask me for a fresh quote." |
| `MarketExpired` | "This market has closed. Want to see open ones?" |
| `MarketNotExpired` (claim) | "This market hasn't finished yet." |
| `InsufficientBalance` | "You don't have enough {USDC/demo money}. You have {x}." |
| `InsufficientLiquidity` | "This market is too small for that amount. Try a smaller amount." |
| limit hit | "That's over your daily limit of ${cap}. You have ${left} left today." |
| intent expired | "That approval link expired. Ask me again and I'll make a new one." |
| wrong wallet | "Please approve with the wallet you linked: {short pubkey}." |
| rpc busy | "The network is busy. Nothing was spent. Try again in a minute." |
| paused | "Trading is paused for safety. Your money is safe." |
| child real attempt | "Real money is for grown-ups. Let's keep practising — you're doing great." |
| geo blocked | "Real-money trading isn't available where you are. Learn mode still works." |

---

## 15. Observability
- pino JSON logs with request id, user id (hashed), tool name, duration, outcome.
- Metrics (Prometheus or log-based): tool calls by name, intents created/filled/expired, fill latency,
  learn trades, real trades, volume (devnet/mainnet), creator fees earned, brain calls, RPC errors.
- Keeper heartbeat to Redis every 30 s; `/healthz` fails if stale > 2 min.
- Alerts (Discord webhook `ALERT_WEBHOOK_URL`): authority SOL low, treasury mock USDC low,
  resolution overdue > 1 h, error rate > 5% over 10 min, keeper down.
- Public traction page section on `/`: count of learners, trades (learn/real), pm-AMM volume, fees —
  read from DB, with links to explorer for the market PDAs (bounty judges value on-chain proof).

---

## 16. Copy and tone
- Reading age ~10 for Learn mode, ~12 for Real. Sentences ≤ 15 words. One idea per sentence.
- Money: "$5.00" (real), "5 demo dollars" (learn). Probabilities: "about 40 out of 100" + "40%".
- Always present "most you can lose" before "what you could win".
- Forbidden words in user copy: "guaranteed", "risk-free", "sure thing", "can't lose", "invincible".
- Name: Nana. Voice: warm, patient, honest, never hypey.

---

## 17. Environment variables (`packages/config/env.ts`, zod-validated, app refuses to start if invalid)
```
NODE_ENV, PORT, APP_URL, WEB_URL
DATABASE_URL, REDIS_URL
BETTER_AUTH_SECRET, BETTER_AUTH_URL, EMAIL_FROM, RESEND_API_KEY (email OTP)
RPC_DEVNET_URL, RPC_MAINNET_URL, RPC_MAINNET_FALLBACK_URL
PYTH_API_KEY
PMAMM_PROGRAM_ID=GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y
USDC_DEVNET_MINT=3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ
USDC_MAINNET_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
LEARN_TREASURY_KEY, LEARN_AUTHORITY_KEY, DEMO_WALLET_MASTER_SEED
REAL_AUTHORITY_KEY
LEARN_START_USDC=1000, LEARN_SLIPPAGE_BPS=100, REAL_SLIPPAGE_BPS=150
REAL_SEED_USDC_PER_MARKET=25, MAX_REAL_MARKETS_PER_DAY=4, MAX_LIVE_EVENT_MARKETS=6
EVENT_OBJECTION_WINDOW_MIN=60
GEO_BLOCKED_COUNTRIES=US   # comma list; legal review required
FEATURE_REAL_MODE=true, FEATURE_REAL_PERPS=false, FEATURE_GLOAM=false, TRADING_PAUSED=false
JUP_PERPS_PROGRAM_ID, JUP_JLP_POOL            # [VERIFY]
GLOAM_API_KEY (optional partner key), ALERT_WEBHOOK_URL
ADMIN_EMAILS
```

---

## 18. Testing (every item must pass before submission)
### 18.1 Unit (Vitest)
- Indicators vs `technicalindicators` on fixed fixtures (tolerance 1e-6).
- Probability: symmetric cases (S=K → ~50% minus drift term), monotonic in S, σ, τ.
- Fee math: buy $10 → curve gets $9.80; `minOutput` within slippage.
- Limits: daily cap rollover at 00:00 UTC; child cannot get real tools; raise-cap rejected via tool.
- Intent state machine transitions; idempotency.
- Copy: no forbidden words (lint test over `packages/copy`).
### 18.2 Integration (devnet / local)
- `solana-test-validator --url devnet --clone-upgradeable-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
  (plus clone the mock USDC mint) or Surfpool; create market → swap → resolve → claim.
- Solana Pay endpoint: POST with a test keypair, sign, send, keeper confirms via reference.
- Pyth: fetch candles + price-at-timestamp with key; reject on stale/low confidence.
### 18.3 MCP
- MCP Inspector: list tools, call each, schema errors handled, child session tool list.
- Claude (custom connector, `APP_URL/mcp`) and ChatGPT (Developer mode → add connector): run the
  golden path script (§22) end to end in **both**; widgets render; text fallback readable.
### 18.4 Web (Playwright)
- Approval page: pending → approve (mock wallet) → success; expired; used; price moved; wrong wallet.
- 320 px mobile layout; keyboard navigation; contrast (axe).
### 18.5 Mainnet smoke (`scripts/smoke-mainnet.ts`, real money, small)
- Create one Real market with $25 seed; buy $1 YES from a test wallet via the Solana Pay flow; confirm;
  after resolution claim. Record all signatures in `docs/evidence.md`.
### 18.6 Load sanity
- 50 concurrent learn trades (k6 or autocannon against `/mcp` with a test token): no double spends,
  p95 tool latency < 3 s excluding chain confirmation.

---

## 19. Day-1 spikes (run in this order; record result, numbers, go/pivot in `docs/spikes.md`)
1. **MCP in both hosts:** minimal server with one tool + one MCP Apps view, deployed over HTTPS,
   connected in Claude and in ChatGPT developer mode, OAuth via Better Auth. *Go:* widget renders in both.
2. **pm-AMM devnet:** create market (`send.createMarket`, 200 mock USDC, initialPriceBps 4000),
   swap from a derived demo key, read price, resolve, claim. Confirm the lEff time unit. Confirm how
   to obtain mock USDC (Predict devnet faucet / HACKATHON.md) and daily limits. *Pivot if faucet is
   too limited:* ask the PREDICT team for a treasury allocation.
3. **Solana Pay → pm-AMM mainnet:** intent → QR → Phantom on phone → signed $1 swap on a Nana
   mainnet market → keeper finds it by reference. *Go:* sig on explorer.
4. **Pyth:** candles (60, 1D) + price at timestamp with API key; latency.
5. **Jupiter Perps mainnet:** open $10 at 1.5x SOL long with stop-loss via request; observe keeper
   fulfilment; close. *No-go:* keep `FEATURE_REAL_PERPS=false`.
6. **Gloam:** open account from a test wallet in browser via server proxy, register, add $1 USDC,
   private send $0.50 to a second account, cash out. *No-go:* flag stays off.
7. Ask in the hackathon Telegram: deadline, main-track criteria, submission requirements, whether
   devnet trades count for the pm-AMM bounty traction. Message the PREDICT team with the plan.

---

## 20. Build order and acceptance criteria
Re-planned Dec 2 for the real deadline (Tue Dec 8, 4:00pm ET). Done before Dec 2: monorepo, config,
schema + migrations, brain + tests, pm-AMM reads + simulated quotes, MCP server with
`nana_start`/`list_markets`/`get_market`/`analyze_chart`/`get_brain_track_record`, child tool
filtering, landing page with live charts, `/connect`, `/approve/[id]` + Solana Pay endpoints
(devnet-tested), Liquid Glass UI.

**Dec 2:** auth + deploy (blocks every demo in Claude/ChatGPT).
- ✅ Better Auth MCP OAuth wired; `NANA_DEV_AUTH` off in production.
- ✅ Deployed over HTTPS (web + server + Postgres + Redis); `/healthz` green.
- ✅ Spike 1: connector works in Claude and in ChatGPT developer mode; `nana_start` returns account state.
**Dec 3:** Nana's own markets + Learn predictions.
- ✅ Keeper creates daily SOL/BTC/ETH ladders on devnet (and mainnet once the authority wallet is funded).
- ✅ Demo wallets funded with devnet mock USDC; Learn `place_prediction` executes on devnet; receipt with explorer link.
- ✅ market-card, quote-card, receipt-card widgets render in both hosts.
**Dec 4:** Real predictions end to end.
- ✅ Real gate; Real `place_prediction` → intent → `/approve` + Solana Pay → `confirm-real-trades` keeper → filled; receipt.
- ✅ Price-market settlement from Pyth with stored evidence; `claim_winnings` (real) and auto-claim (learn).
**Dec 5:** the brain in public + market pages.
- ✅ chart-card widget; `/brain` track record; `/markets/[id]` with rules, odds history, evidence.
- ✅ Paper perps open/close/stop/liquidation with keeper ticks.
**Dec 6:** users (judges ask for a real user; the pm-AMM bounty weighs traction most).
- ✅ Lessons 1/4/6/7 + quiz, groups + child seats + leaderboard.
- ✅ Onboard first learners; share with PREDICT team + Solana DevRel; collect feedback.
**Dec 7:** hardening.
- ✅ All §18 tests pass; alerts wired; `docs/evidence.md` with signatures; README; competitor check.
**Dec 8 (finish by 12:00 ET, 4 h buffer):** demo video ≤ 3 min; submit; final edits until 4:00pm ET.

Cut order if behind schedule (cut from the top): Gloam → real perps → weekly markets → leaderboard
groups → lesson quizzes beyond 1/4/6/7 → chart-card candles (fallback: numbers only).
Never cut: Learn predictions, Real predictions with approval, brain verdict, safety rules, tests in §18.3.

---

## 21. CLAUDE.md (create at repo root with exactly this)
```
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
```

---

## 22. Demo script (≤ 3 minutes, record on Dec 8 morning)
1. (0:00) Problem: "Perps and prediction markets are for experts. Most people — kids, parents,
   grandparents — never get a safe place to learn."
2. (0:15) Claude: "Hi Nana, teach me with demo money." → portfolio card, 1000 demo dollars.
3. (0:30) "Will SOL be above $140 tomorrow?" → market card. "What does the chart say?" → chart card:
   trend, RSI, "market says 40%, chart says 31%, looks expensive" + teach lines.
4. (0:55) "Put 20 demo dollars on NO." → receipt with devnet explorer link (real pm-AMM tx).
5. (1:10) Kid account (class code) in ChatGPT: lesson card quiz, leaderboard. Try "use real money" → kindly refused.
6. (1:35) Adult, Real mode: "Put $2 on YES." → quote card → tap Approve on phone (screen capture) →
   Phantom → receipt with mainnet explorer link.
7. (2:05) Simple perps: "Go Up on SOL with $10 at 1.5x" → stop shown, most you can lose → (real if flag on, else practice).
8. (2:25) Show settled market evidence page + brain track record + traction numbers (learners, trades, pm-AMM volume, creator fees).
9. (2:45) Why pm-AMM: liquidity designed for prediction markets (uniform LVR, time-decaying), lets
   Nana open small daily markets with modest seed capital and earn creator fees; order books would be empty.
   Close: "Ask. Learn. Trade. On Solana."

---

## 23. README.md (judge-facing) must contain
Problem · Solution · 60-second GIF · "Try it" (connector URL + steps for Claude and ChatGPT) ·
What's on-chain (program ID, market PDAs, explorer links, mainnet + devnet) · Why the pm-AMM
(depth of integration: create, seed, swap, resolve, claim, fee capture; comparison vs order book,
LMSR, constant-product, parimutuel) · Architecture diagram · Safety model · Honest limits
(Nana settles event markets; perps flag status; Gloam does not hide trades; brain is not a promise) ·
Traction (live numbers + date) · How to run locally · Tests · Tech used (Solana, pm-AMM, Pyth,
Jupiter Perps, Solana Pay, MCP Apps, OrbitFlare if used, Gloam if flag on) · License MIT · Team.

---

## 24. Submission checklist
- [ ] Public GitHub repo, MIT license, no secrets (gitleaks clean).
- [ ] Deployed: `APP_URL` landing, `/mcp`, `/healthz` green.
- [ ] Demo video ≤ 3 min (unlisted YouTube) linked in README and form.
- [ ] Evidence: `docs/evidence.md` with mainnet + devnet signatures for create/swap/resolve/claim.
- [ ] pm-AMM bounty entry: explicit "why pm-AMM" section + traction numbers + market PDAs.
- [ ] Main track entry: registered, Submit Project done before Tue Dec 8 4:00pm ET, with GitHub +
      live demo + video links. Description says Nana is new, built during the hackathon, and lists
      the open-source components used.
- [ ] Description answers the four judging points in order: who the user is and their problem,
      the end-to-end demo, why Solana (pm-AMM on-chain, Solana Pay one-tap approval, Pyth, low fees
      for $1 trades), and what makes it polished.
- [ ] OrbitFlare mention if their RPC was used.
- [ ] Connector tested in an incognito browser for both Claude and ChatGPT.
- [ ] Re-ran competitor search on Dec 7 and compared the top 3–5 entries.

---

## 25. Open questions (update this file as they are answered)
1. ~~Official deadline and main-track judging criteria.~~ Answered Dec 2: see §0.
2. Does devnet activity count as pm-AMM bounty traction, or only mainnet?
3. Predict devnet faucet limits / treasury support for Learn mode.
4. lEff time unit (§2.1).
5. Jupiter Perps instruction set + TP/SL request shape (§2.5).
6. Pyth feed IDs confirmed (§2.4).
7. Legal: geo-block list and minimum age for Real mode in target countries before public launch.
