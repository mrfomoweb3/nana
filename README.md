# Nana

Learn prediction markets by chatting with Claude or ChatGPT. Hourly price markets on Solana that settle themselves from Pyth, with cards right in the chat.

![Network: Solana devnet](https://img.shields.io/badge/Solana-devnet-9945FF) ![Live demo](https://img.shields.io/badge/demo-live-2ea44f) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6) ![MCP Apps](https://img.shields.io/badge/MCP-Apps-000000)

Nana is an MCP server and web app for people who already use Claude or ChatGPT but have never traded. Ask about a market and get a plain-English answer with a live chart. Then confirm a bet on a card inside the chat; the AI can never press Confirm for you. Everything runs on Solana devnet with free demo money, on markets that settle from the Pyth price with the proof published.

## Demo

- **Live app:** https://nana.mrfomolabs.xyz
- **MCP URL (add this to Claude or ChatGPT):** `https://nana.mrfomolabs.xyz/mcp`
- **Markets and proofs:** https://nana.mrfomolabs.xyz/markets · **Leaderboard:** https://nana.mrfomolabs.xyz/leaderboard

> 🎥 **Demo video (68 s, narrated):** [docs/media/nana-explainer.mp4](docs/media/nana-explainer.mp4)
>
> _Prices in the video are for illustration. The live devnet markets use the real Pyth price at the time._

[![The bet card in Claude: exact numbers and a Confirm button only you can press](docs/screenshot.png)](docs/media/nana-explainer.mp4)

![The same Nana profile in Claude on a MacBook and ChatGPT on an iPhone](docs/media/same-profile.png)

## Contents

- [Problem](#problem)
- [Solution](#solution)
- [How to test](#how-to-test)
- [What's new in this hackathon](#whats-new-in-this-hackathon)
- [Why Solana](#why-solana)
- [Why pm-AMM](#why-pm-amm)
- [Traction](#traction)
- [Partner tech](#partner-tech)
- [Trust model](#trust-model)
- [Architecture](#architecture)
- [Flowchart](#flowchart)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [MCP tools](#mcp-tools)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Team and acknowledgements](#team-and-acknowledgements)

## Problem

- **Who:** curious beginners who already chat with Claude or ChatGPT every day, but have never traded. Wallets, charts and jargon put them off, and they are afraid of losing money.
- **The first step is the hardest part:** trying a prediction market today means buying crypto, installing a wallet and learning a trading screen before placing a single bet. A beginner risks real money just to find out how it works.
- **Trust:** many markets are settled by a person, and users have to trust that person's call.

## Solution

Nana meets beginners in the chat they already use. It explains a market in plain words and draws the chart in the chat. It quotes exact numbers ("you pay 5, you get 9.72 if right, you lose 5 if wrong") on a bet card that only the person can confirm. The markets are short (one hour), cheap to run on Solana, and settle automatically from Pyth. Every result shows the price, its publish time and the transaction.

**Key features**

- **Cards in the chat (MCP Apps):** a bet card with a Confirm button only the person can press, an interactive TradingView chart (zoom, 1H/4H/1D, the market's strike line, floors and ceilings), and a profile card.
- **Hourly self-settling markets:** "Will SOL be above $X at HH:00 UTC?" on the pm-AMM, strike set from the live Pyth price. At the close Nana reads Pyth for that exact second, refuses stale or uncertain prices, resolves on-chain and pays winners.
- **Plain-English chart brain:** trend, RSI, normal move size, floors and ceilings, and the chart's chance compared with the market's odds. All of it is computed in code and tested, and always followed by a "not a promise" line.
- **One profile everywhere:** "create my wallet" in any chat gives a practice wallet with 1,000 demo dollars. The same profile, wallet and bets show in Claude, ChatGPT and the web dashboard. A one-time 6-character sync code moves it to another chat.
- **Verified human (World ID 4.0):** one person, one profile, which keeps the leaderboard fair.
- **Nothing to install:** guest sign-in or an email code. Nana pays all network fees. Phone users can open the bet page in Phantom or Solflare.
- **"Did I win?":** the result, the payout, the Pyth price that settled it and the Solscan proof. Public odds history and a profit leaderboard.

## How to test

**Needs:** a Claude account (claude.ai with custom connectors) or ChatGPT with developer mode. No wallet, no crypto, nothing to install.

1. **Add Nana.** In Claude: Settings → Connectors → Add custom connector. Name it `Nana`, paste `https://nana.mrfomolabs.xyz/mcp`, click Connect, then **Continue as a guest**.
   → You are signed in. Step-by-step help for both apps: https://nana.mrfomolabs.xyz/connect
2. **Ask:** "Show me a SOL chart. Should I bet it goes up this hour?"
   → An interactive chart card appears with the strike line of the open hourly market. Nana explains the trend, the distance to the line, the typical move before the close and the chart's chance compared with the market's, then adds a not-a-promise line.
3. **Say:** "Put 5 on yes."
   → A bet card shows what you pay, the fee, the most you can lose and what you get if right, with a **Confirm bet** button.
4. **Tap Confirm bet on the card.**
   → The card re-checks the price and places the bet from your practice wallet: "✓ Done. Your bet is on Solana" with a Solscan link. If the card can't show, Nana gives a `/t/:id` link that does the same.
5. **Ask:** "Show my Nana profile."
   → The profile card shows your nickname, wallet, demo money, open bets, record and rank, a link to your dashboard, and "Get a sync code" to use the same profile in ChatGPT.
6. **After the hour, ask:** "Did I win?"
   → "Won ✓ … paid 9.72 demo dollars … Pyth said $… at 15:00 UTC … Proof: solscan.io/tx/…". Every settled market and its proof is listed at `/markets`.

**Automated checks**

```bash
pnpm lint && pnpm typecheck && pnpm test      # all packages; passing = "Tasks: N successful"
```

End-to-end scripts against a local server (`NANA_DEV_AUTH=true`), each ending with `ALL PASSED`:

```bash
npx tsx --env-file=apps/server/.env scripts/learn-flow.ts --settle   # question → link → confirm → settle → "did I win?"
npx tsx scripts/card-flow.ts      # bet card: app-only tools, re-quote, confirm once, another user refused
npx tsx scripts/profile-flow.ts   # profile, nickname, sync code works once, same wallet
npx tsx scripts/chart-flow.ts     # chart card linked and served, chart_view app-only
DATABASE_URL=postgres://localhost:5432/nana_dev npx tsx scripts/world-flow.ts   # one human, one profile
```

## What's new in this hackathon

All of Nana was built during the Solana Foundation "Perps and Prediction Markets" hackathon (Dec 2026). There is no earlier codebase. New work includes:

- The MCP server (Streamable HTTP) with OAuth 2.1 sign-in for Claude and ChatGPT: Better Auth with dynamic client registration, guest accounts, email codes, and a sync-code sign-in plugin.
- **MCP Apps cards** (`apps/widgets`): bet card, interactive chart card and profile card. Card-only tools (`trade_link_quote`, `trade_link_confirm`, `chart_view`) are hidden from the model.
- The keeper: rolling hourly markets on pm-AMM, Pyth settlement with stored evidence, automatic winner payouts, and odds sampling for history charts.
- The chart brain: trend, RSI, volatility, floors and ceilings, and a model chance compared with market odds, all in code with tests.
- Learn mode: Nana's own demo-dollar SPL mint, per-user practice wallets, and a treasury that pays fees.
- Profiles that sync across chats, a profit leaderboard, World ID "verified human", and bring-your-own-wallet (Phantom or Solflare on devnet).
- The web app: landing page, `/connect`, `/dashboard` (trade, positions, history, sync), `/t/:id`, `/markets`, `/m/:id` with odds chart and resolution proof, `/leaderboard`, `/legal`.

Open-source parts we use (not ours): pm-AMM program and `@pm-amm/sdk`, Pyth (Hermes and Benchmarks), `@modelcontextprotocol/*` and MCP Apps, Better Auth, TradingView Lightweight Charts, World IDKit, Solana web3.js and Wallet Adapter, Next.js, Drizzle, Resend, and the public Coinbase Exchange candles API.

## Why Solana

- **Hourly markets need cheap, fast transactions.** A new market every hour for each coin, small practice bets and an automatic payout to every winner only work when each transaction costs a fraction of a cent and confirms in under a second. That is what lets a beginner tap Confirm and see "Done" a moment later.
- **The whole flow lives on one chain.** The market engine (pm-AMM), the settlement price (Pyth), the wallets people can bring (Phantom, Solflare) and the proof (Solscan) are all native to Solana. Nothing is bridged and nothing settles off-chain.
- **Proof anyone can check.** Every bet, settlement and payout is a Solana transaction, linked from the chat and from the market page.
- **A path to real money.** Solana Pay lets a person sign a real-money bet in their own wallet. That path is built in Nana and switched off for this hackathon.

## Why pm-AMM

Every market Nana shows, explains, quotes, trades and settles is a real pm-AMM market on Solana devnet (program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, `@pm-amm/sdk` 0.2.0). Without the pm-AMM, Nana has nothing to show.

- **Built for outcome tokens.** A YES/NO price is a probability that moves faster as the deadline gets close. The pm-AMM is designed for that, which matters for markets that last one hour; a constant-product pool is not.
- **Live odds without an order book.** A new market every hour for each coin would never attract enough market makers, and beginners would see empty books. One seeded pool gives a live YES and NO price from the first second.
- **Exact quotes for beginners.** Nana simulates each swap against the pool, so the bet card shows the real fee, shares, win amount, loss amount and price impact, and re-quotes before the confirm.
- **Used across the whole lifecycle:** create (Pyth strike, seeded liquidity), price (from on-chain reserves), quote (simulated swap, including the 2% fee), trade (practice wallet, Phantom or Solflare), resolve (from Pyth), redeem (automatic payouts, `claim_winnings` as backup) and odds history (sampled from the pool). The integration lives in `packages/chain`.

## Traction

Read from the live public API (`/api/markets`, `/api/leaderboard`) on Tue 8 Dec 2026 at 16:50 UTC, Solana devnet:

| | |
|---|---|
| Markets created on the pm-AMM | 14 (hourly SOL markets plus earlier daily SOL, BTC and ETH markets) |
| Markets settled from Pyth, with proof published | 12 |
| Settled bets (pm-AMM swaps) | 5, from 4 players |

These are early numbers from the hackathon week. Every market, its creation transaction and its settlement transaction are listed at https://nana.mrfomolabs.xyz/markets.

## Partner tech

| Partner | How Nana uses it |
|---|---|
| **World** | World ID 4.0 "Verify I'm human" on the dashboard (`@worldcoin/idkit` 4.6). The server signs each request, checks the proof with World's v4 verify API, and stores the nullifier so one human backs at most one profile. A ✓ Verified human badge shows on the dashboard and the in-chat profile card. |
| **Phantom** | Bring-your-own-wallet on the bet page (`/t/:id`): sign the devnet bet with Phantom (Wallet Adapter). On phones, "Open in Phantom" uses Phantom's browse deeplink. |
| **Solflare** | Detected automatically (Wallet Standard) on the same page. On phones, "Open in Solflare" uses Solflare's browse deeplink. |
| **TradingView** | The in-chat chart card is built with TradingView Lightweight Charts, with a "Full chart on TradingView" button. |

## Trust model

| Question | Answer |
|---|---|
| Can the AI move money? | No. Chat tools can read, quote and prepare a bet. A bet happens only when the person taps **Confirm** on the card or on `/t/:id`. The confirm tool is app-only (MCP Apps `visibility: ["app"]`), so hosts hide it from the model. Each bet can be placed once (atomic `pending → approved`), only by its owner, within 10 minutes, and is re-quoted first (a move over 2% shows the new numbers). |
| Do private keys pass through the chat or MCP? | No. No key is ever in a tool input or output. |
| Who holds the practice wallets? | Nana's server. Each user's devnet wallet is derived from a server seed, so beginners need nothing installed. It holds only demo dollars on devnet. People who prefer their own wallet can sign with Phantom or Solflare instead. Real money (mainnet) would use the person's own wallet through Solana Pay. That path is built but switched off for this hackathon. |
| How does a profile move between chats? | A one-time 6-character code that lasts 10 minutes and works once. It is stored only as a SHA-256 hash, and sign-in attempts are rate-limited to 5 a minute. Only the signed-in person can make one. |
| What does World ID reveal? | Nothing about who you are. Nana stores only World's nullifier for its own app and action, which is enough to stop one person backing two profiles. The signing key stays on the server. |
| Who settles markets? | Nana's keeper, as a **trusted resolver** (the pm-AMM market authority is Nana's key, not a program-derived account). It reads the Pyth price for the exact closing second and refuses stale or uncertain prices. For every market it publishes the price, the confidence band, the publish time, the Pyth URL, a SHA-256 of the raw response and the transaction (`/m/:id`). If the chain already shows a different result, Nana never overwrites it and flags it for a human. A PDA-resolver design that removes this trust is in `docs/spikes.md`. |
| What can go wrong? | A late or wide Pyth price delays settlement; Nana never guesses. If the candle source is down, the chart card says prices are late, and explanations fall back to a Pyth-only read. |

## Architecture

```mermaid
graph LR
  U["Person in Claude / ChatGPT"] -->|"MCP over HTTPS + OAuth"| W["apps/web (Next.js)<br/>dashboard · /t/:id · /markets"]
  U -->|"taps on cards"| WG["apps/widgets (MCP Apps)<br/>bet · chart · profile cards"]
  WG -->|"app-only tool calls"| W
  W -->|"proxies /mcp, /api"| S["apps/server (Express)<br/>MCP tools + REST + Better Auth"]
  S --> K["Keeper (in-process)<br/>hourly markets · settlement · odds"]
  S --> BR["packages/brain<br/>trend · levels · chance"]
  S -->|"swaps from practice wallet<br/>fees paid by treasury"| P["pm-AMM program (devnet)"]
  K -->|"create · resolve · claim"| P
  K -->|"price at close"| PY["Pyth Benchmarks / Hermes"]
  BR -->|"candles"| CB["Coinbase public API"]
  S -->|"proof check"| WID["World ID verify API"]
  S -->|"sign-in codes"| RS["Resend"]
  S --> DB[("Postgres<br/>users · markets · intents · trades · evidence")]
```

- **apps/web:** the one public origin. It serves the landing page, connect guide, sign-in, dashboard, the `/t/:id` confirm page, public market pages and the leaderboard. It proxies `/mcp`, `/api` and `/.well-known` to the server, so OAuth cookies and MCP share one origin.
- **apps/widgets:** the in-chat cards, each built into one HTML file and served as `ui://nana/<card>.html`. Cards call app-only tools and hand messages back to the chat.
- **apps/server:** the MCP tools (`src/mcp/tools`), the REST API for the web app, Better Auth with the sync-code plugin, and the Learn, profile and World ID services.
- **Keeper (`src/jobs`):** every 5 minutes it makes sure the next hourly market exists and samples live odds for the history charts; every minute it settles closed markets from Pyth.
- **packages/brain:** indicators and the probability model, pure and unit-tested.
- **packages/chain**, **packages/copy:** pm-AMM transaction building and simulation, and every user-facing sentence.

## Flowchart

```mermaid
sequenceDiagram
  participant P as Person (chat)
  participant AI as Claude / ChatGPT
  participant Card as Card in chat
  participant N as Nana server
  participant C as Solana devnet (pm-AMM)
  participant Py as Pyth
  P->>AI: Show me a SOL chart. Bet up?
  AI->>N: analyze_chart, explain_market
  N-->>Card: chart card (candles, strike line, levels)
  N-->>AI: trend, typical move, chance vs odds, not a promise
  P->>AI: Put 5 on yes
  AI->>N: create_trade_link
  N->>C: simulate the swap (exact quote)
  N-->>Card: bet card (pay, fee, most you can lose, if right)
  Card->>N: trade_link_quote (app-only re-check)
  P->>Card: Confirm bet
  Card->>N: trade_link_confirm (seen shares)
  alt shares dropped more than 2%
    N-->>Card: new numbers, confirm again
  else ok
    N->>C: swap from practice wallet
    N-->>Card: Done + Solscan link
  end
  Note over N,C: Hour ends
  N->>Py: price at the exact close second
  alt stale or wide price
    N->>N: wait, retry next minute
  else fresh
    N->>C: resolve, then pay winners
  end
  P->>AI: Did I win?
  AI->>N: get_positions
  N-->>AI: Won/Lost, payout, Pyth price, proof tx
```

## Tech stack

| Area | Tools |
|---|---|
| Frontend | Next.js 16, React 19, Tailwind CSS 4, Solana Wallet Adapter, World IDKit 4.6 |
| In-chat cards | MCP Apps (`@modelcontextprotocol/ext-apps` 2.0.4), TradingView Lightweight Charts 5.3, esbuild |
| Backend | Node 24, Express 5, TypeScript (strict), Drizzle ORM, Postgres, Redis |
| AI / agent | MCP (`@modelcontextprotocol/server` v2, Streamable HTTP), Better Auth 1.7 (OAuth 2.1, MCP plugin, anonymous, email OTP) |
| Blockchain | Solana devnet, pm-AMM (`@pm-amm/sdk` 0.2.0, program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`), Pyth Hermes and Benchmarks, `@solana/web3.js` 1.98 |
| Identity and email | World ID 4.0, Resend |
| Infra | Railway (web, server, Postgres, Redis), Docker |
| Tooling | pnpm workspaces, Turborepo, Vitest |

## Getting started

**Prerequisites:** Node 24, pnpm 10, Postgres and Redis running locally, a devnet RPC URL (for example Helius, free), and a little devnet SOL from https://faucet.solana.com. A Pyth API key is optional for charts but needed for settlement.

```bash
git clone https://github.com/mrfomoweb3/nana.git && cd nana
pnpm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
npx tsx scripts/keys-new.ts            # your own devnet keys, saved outside the repo
```

Fund the printed treasury and authority addresses with devnet SOL, then:

```bash
npx tsx --env-file=apps/server/.env scripts/learn-setup.ts   # demo-dollar mint + supply
pnpm --filter "./packages/*" build && pnpm --filter @nana/widgets build
node packages/db/dist/migrate.js                             # with DATABASE_URL set
```

**Environment variables** (server, `apps/server/.env`)

| Variable | What it is for | Required |
|---|---|---|
| `APP_URL`, `WEB_URL`, `BETTER_AUTH_URL` | The one public origin (the web app) | Yes |
| `BETTER_AUTH_SECRET` | Session signing (`openssl rand -hex 32`) | Yes |
| `DATABASE_URL`, `REDIS_URL` | Postgres and Redis | Yes |
| `RPC_DEVNET_URL`, `RPC_MAINNET_URL` | Your own RPC endpoints | Yes |
| `LEARN_TREASURY_KEY`, `LEARN_AUTHORITY_KEY`, `DEMO_WALLET_MASTER_SEED` | Treasury (fees, demo dollars), market authority, and practice-wallet seed. From `keys-new.ts` | Yes |
| `USDC_DEVNET_MINT` | Your demo-dollar mint, from `learn-setup.ts` | Yes |
| `PYTH_API_KEY` | Pyth Hermes and Benchmarks; settlement needs it | For settlement |
| `KEEPER_ENABLED` | Run the hourly markets and settlement in-process | No (default `false`) |
| `HOURLY_ASSETS` | Coins with hourly markets, for example `SOL,BTC,ETH` (about 0.028 devnet SOL per market) | No |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email sign-in codes | No |
| `WORLD_APP_ID`, `WORLD_RP_ID`, `WORLD_RP_SIGNING_KEY` | World ID "verified human", from developer.world.org (the signing key is a secret) | No |
| `WORLD_ENV` | `staging` (World simulator) or `production` | No (default `production`) |
| `NANA_DEV_AUTH` | Local tests only: accept `Bearer dev:<userId>` on `/mcp`. Refused in production | No |

Web (`apps/web/.env.local`): `NANA_API_URL` (the server, read at build time) and `APP_URL`.

**Run locally**

```bash
cd apps/server && npx tsx --env-file=.env src/index.ts    # http://localhost:8787
cd apps/web && npx next dev -p 3000                       # http://localhost:3000
```

## Project structure

```text
apps/
  server/        MCP tools, REST API, auth, services, keeper jobs
    src/mcp/tools/   markets, trade (bet card), chart (chart card), profile, leaderboard, start
    src/services/    learn, trade-links, profile (sync codes), world (World ID), leaderboard
    src/jobs/        hourly.ts (markets), settle.ts (Pyth settlement), odds.ts, keeper.ts
    src/sync-auth.ts Better Auth plugin: sign in with a sync code
  web/           Next.js: /, /connect, /dashboard, /t/[id], /markets, /m/[id], /leaderboard, /link, /legal
  widgets/       MCP Apps cards: quote-card (bet), chart-card, profile-card
packages/
  brain/         indicators + probability model (tested)
  chain/         pm-AMM + Pyth helpers
  copy/          every user-facing string
  core/          money math, limits, modes, intent state machine
  db/            Drizzle schema + migrations
  config/        env schema, feeds, limits
scripts/         *-flow.ts end-to-end checks, settle-now.ts, smoke tests, setup
docs/            PRD.md, LAUNCH.md, spikes.md (every spike and its result)
```

## Deployment

- **Hosting:** Railway project with four services: `web` (`Dockerfile.web`, custom domain `nana.mrfomolabs.xyz`), `server` (`Dockerfile.server`, which builds the cards and runs migrations at boot, `KEEPER_ENABLED=true`), Postgres and Redis. The web service reaches the server on Railway's private network.
- **On-chain (devnet):** pm-AMM program [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet); demo-dollar mint [`HUof9WyipUEpQpn6EpVfZysUEkrZp8L3esaPtka1bPwS`](https://solscan.io/token/HUof9WyipUEpQpn6EpVfZysUEkrZp8L3esaPtka1bPwS?cluster=devnet). Every market's account and its create and resolve transactions are linked from `/m/:id`.
- **Live markets:** the deployment runs SOL hourly markets (`HOURLY_ASSETS=SOL`); BTC and ETH can be switched on with the same setting. Charts cover SOL, BTC and ETH.

```bash
railway up --service server --detach && railway up --service web --detach
```

## MCP tools

| Tool | Input | Does |
|---|---|---|
| `nana_start` | — | Sets up the practice wallet (1,000 demo dollars), explains how Nana works, links the dashboard |
| `my_profile` | — | Profile card: nickname, practice wallet (created on first use), money, record, rank, dashboard link |
| `set_nickname` | `nickname` | Changes the nickname everywhere |
| `get_sync_code` | — | One-time code to use the same profile in another chat |
| `list_markets` | `asset?`, `status?` | Open (or settled) markets with live odds |
| `get_market` | `market_id` | Rules, odds, and once settled the evidence |
| `explain_market` | `market_id` | Pyth price compared with the line, time left, trend, typical move, chart chance compared with market odds |
| `analyze_chart` | `asset`, `timeframe?`, `market_id?` | Interactive chart card plus the chart brain's read |
| `quote_bet` | `market_id`, `side`, `amount` | Exact fee, shares, win amount, loss amount and price impact (simulated) |
| `create_trade_link` | `market_id`, `side`, `amount` | Bet card (and `/t/:id` link). **Never places the bet** |
| `get_positions` | — | Open bets, plus results with payout, Pyth price and proof |
| `claim_winnings` | — | Pays any winnings the automatic payout missed |
| `get_learn_money` | — | Daily top-up back to the starting amount |
| `get_leaderboard` | — | Top players by demo-money profit |
| `perp_check` | `asset`, `direction`, `leverage` | Liquidation price and move size (calculator only) |
| `get_brain_track_record` | — | The chart brain's score compared with the market's |
| `trade_link_quote`, `trade_link_confirm`, `chart_view` | — | **Card-only** (hidden from the model): re-check, the person's Confirm tap, chart timeframe and refresh |

Example: `create_trade_link {"market_id":"sol-1h-20261208-1500-learn","side":"yes","amount":5}` shows the bet card and returns `https://nana.mrfomolabs.xyz/t/<uuid>`.

## Roadmap

### Done during the hackathon

- [x] Hourly pm-AMM markets with Pyth settlement and stored proof
- [x] MCP server for Claude and ChatGPT with OAuth, guest and email sign-in
- [x] Chat → bet card → confirm → settle → "did I win?" on devnet
- [x] In-chat cards: bet, interactive TradingView chart, profile
- [x] One profile across chats (sync codes), dashboard, leaderboard, odds history
- [x] Bring-your-own wallet (Phantom, Solflare on devnet) and World ID verified human

### If we win: from demo money to everyone

The prize goes into turning Nana from a devnet demo into a product anyone can use safely, in their own chat app, with real money only when they are ready. Each phase ships only when the one before it is stable.

**Phase 1: Safe for real money (first month)**

- [ ] **Trust-minimized settlement:** move the market authority to a program PDA that can only resolve from a verified Pyth price account, so no Nana key can decide a result (design already in `docs/spikes.md`).
- [ ] **Security audit** of the resolver program and the bet flow, plus a public bug bounty.
- [ ] **Legal review** for prediction markets in each launch country, with final Terms and Risk notice.
- [ ] **Safety rails switched on:** 18+ check, country checks, daily spending limits, cooling-off, and self-exclusion.

**Phase 2: Mainnet launch (months 2–3)**

- [ ] **Real money on Solana mainnet** in USDC through Solana Pay. You always sign in your own wallet (Phantom, Solflare, Backpack); Nana never holds your money. This path is already built and switched off.
- [ ] **Learn first, then real:** everyone starts with demo money, and moving to real money is a deliberate step with small default limits.
- [ ] **More markets:** BTC and ETH hourly markets, daily markets, and simple event markets ("Will X happen by Friday?") with clear rules and published resolution sources.
- [ ] **Live status page and alerts** for settlement, so anyone can check every market resolved on time.

**Phase 3: Nana for everybody (months 3–6)**

- [ ] **Every chat app:** listed in the ChatGPT app directory and the Claude connector directory, then any other assistant that supports MCP.
- [ ] **Plain language in more languages:** Spanish, French, Portuguese, Yoruba, Hindi and more, with the same simple wording rules.
- [ ] **Accessible by default:** screen-reader-friendly cards, voice-friendly answers, large-text and high-contrast modes, and cards that work on slow phones and low data.
- [ ] **Learn paths:** short lessons inside the chat ("what is a probability?", "what is a liquidation?"), with practice bets after each one.
- [ ] **Friends and classrooms:** private leagues and leaderboards for friend groups, clubs and teachers, in demo money.
- [ ] **Simple perps through Jupiter:** small, capped leverage with the liquidation price shown before every trade (the calculator is already live as `perp_check`).

**Phase 4: Open and community-run**

- [ ] **Open market requests:** people propose markets; Nana checks the rules and the resolution source before opening them.
- [ ] **Public API and open-source SDK** so other apps can add Nana's explain-then-confirm flow and cards.
- [ ] **Monthly public reports:** markets settled, settlement times, disputes, and how the chart brain did against the market.

## Contributing

1. Create a branch from `main` (`git checkout -b feat/my-change`).
2. Keep every user-facing string in `packages/copy`, money as bigint micro-units, and `@solana/web3.js` on 1.98.x. Check a package's real types before using its API.
3. Run `pnpm lint && pnpm typecheck && pnpm test`, record any spike in `docs/spikes.md`, and open a pull request.

## License

MIT. See [LICENSE](LICENSE).

## Team and acknowledgements

- Built by [@mrfomoweb3](https://github.com/mrfomoweb3) and [@mystiquemide](https://github.com/mystiquemide).
- Solana Foundation "Perps and Prediction Markets" hackathon, including the pm-AMM bounty.
- Thanks to pm-AMM, Pyth Network, World, Phantom, Solflare, TradingView (Lightweight Charts), the Model Context Protocol, Better Auth, Resend and Railway.
