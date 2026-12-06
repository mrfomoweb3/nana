# Nana

Learn prediction markets by chatting with Claude or ChatGPT. Hourly price markets on Solana that settle themselves from Pyth.

![Network: Solana devnet](https://img.shields.io/badge/Solana-devnet-9945FF) ![Live demo](https://img.shields.io/badge/demo-live-2ea44f) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)

Nana is an MCP server and web app for people who already use Claude or ChatGPT but have never traded. You ask what a market is doing and get a plain-English answer. When you want to bet, you get a link and confirm it yourself; the AI can never trade for you. Everything runs on Solana devnet with free demo money, on markets that settle from the Pyth price with the proof published.

## Demo

- **Live app:** https://web-production-feedf883.up.railway.app
- **MCP URL (add this to Claude or ChatGPT):** `https://web-production-feedf883.up.railway.app/mcp`
- **Markets:** https://web-production-feedf883.up.railway.app/markets

> 🎥 Demo video: _add link_

![Screenshot](docs/screenshot.png) _add screenshot_

## Contents

- [Problem](#problem)
- [Solution](#solution)
- [How to test](#how-to-test)
- [What's new in this hackathon](#whats-new-in-this-hackathon)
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

Nana meets beginners in the chat they already use. It explains a market in plain words, quotes exact numbers ("you pay 5, you get 9.72 if right, you lose 5 if wrong"), and hands over a link where the person confirms the bet themselves. The markets are short (one hour), cheap to run on Solana, and settle automatically from Pyth, with the price, its publish time and the transaction shown for every result.

**Key features**

- **Hourly price markets:** a keeper opens "Will SOL/BTC/ETH be above $X at HH:00 UTC?" markets on the pm-AMM, each with the strike set to the live Pyth price.
- **Self-settling:** when the hour ends, Nana reads the Pyth price for that exact second. It refuses a price more than 5 s from the close or a confidence band wider than 0.5%, resolves the market on-chain and pays winners automatically.
- **Plain-English advice:** trend, volatility, distance to the line, and the chart's chance compared with the market's odds. All of it is computed in code, followed by a "not financial advice" line.
- **Bet links the AI can't use:** `create_trade_link` stores the quote; `/t/:id` re-checks the price on load and again before placing. If the price has moved more than 2%, you see the new numbers first. One link places at most one bet.
- **Nothing to install:** sign in as a guest and get 1,000 demo dollars (Nana's own SPL token on devnet). Nana pays all network fees.
- **"Did I win?":** `get_positions` shows the result, the payout, the Pyth price that settled it and the Solscan proof.
- **Perps check (calculator only):** `perp_check` shows where a 3x long would be liquidated and how that move compares with a normal day.

## How to test

**Needs:** a Claude account (claude.ai, which supports custom connectors) or ChatGPT with developer mode. No wallet, no crypto, nothing to install.

1. **Add Nana.** In Claude: Settings → Connectors → Add custom connector. Name it `Nana`, paste `https://web-production-feedf883.up.railway.app/mcp`, click Connect, then **Continue as a guest**.
   → You are signed in. Step-by-step help for both hosts: https://web-production-feedf883.up.railway.app/connect
2. **Ask:** "Hi Nana, what's SOL doing this hour? Should I bet it goes up?"
   → Nana lists the open hourly SOL market with its odds. It explains the Pyth price, the distance to the line, the typical move before the close and the chart's chance compared with the market's, then adds a not-advice line.
3. **Say:** "Put 5 on yes."
   → Nana shows the payout and the loss, plus a link like `/t/5daed397-…`.
4. **Open the link and tap Confirm bet.**
   → The page re-checks the price, places the bet from your practice wallet, and shows "Done. Your bet is on Solana" with a Solscan link.
5. **After the hour, ask:** "Did I win?"
   → "Won ✓ … paid 9.72 demo dollars … Pyth said $58.74 at 06:15 UTC … Proof: solscan.io/tx/…". Every settled market and its proof is also listed at `/markets`.

**Automated checks**

```bash
pnpm lint && pnpm typecheck && pnpm test      # all packages; passing = "Tasks: N successful"
```

The judge path against a local server (opens one devnet market closing in about 12 minutes, runs every tool, confirms on the page, checks that a second confirm is refused, then with `--settle` waits for the close and checks "did I win?"):

```bash
npx tsx --env-file=apps/server/.env scripts/learn-flow.ts --settle   # ends with "ALL PASSED"
```

## What's new in this hackathon

All of Nana was built during the Solana Foundation "Perps and Prediction Markets" hackathon (Dec 2026). There is no earlier codebase. New work includes:

- The MCP server (Streamable HTTP) with OAuth 2.1 sign-in for Claude and ChatGPT (Better Auth: dynamic client registration and guest accounts).
- The keeper: rolling hourly markets on pm-AMM, and Pyth settlement with stored evidence and automatic winner payouts.
- The chart brain: trend, RSI, volatility, and a model chance compared with market odds, all in code with tests.
- Learn mode: Nana's own demo-dollar SPL mint, per-user practice wallets, and a treasury that pays fees.
- The web app: landing page, `/connect`, `/dashboard` (trade, positions, history), `/t/:id` confirm page, and `/markets` and `/m/:id` with resolution proof.

Open-source parts we use (not ours): pm-AMM program and `@pm-amm/sdk`, Pyth (Hermes and Benchmarks), `@modelcontextprotocol/*`, Better Auth, Solana web3.js and Wallet Adapter, Next.js, Drizzle, and the public Coinbase Exchange candles API.

## Trust model

| Question | Answer |
|---|---|
| Can the AI move money? | No. Chat tools can read, quote and make a link. A bet happens only when the person taps **Confirm** on `/t/:id`, and the link can place only that one bet, at most once (atomic `pending → approved`), within 10 minutes. |
| Do private keys pass through the chat or MCP? | No. No key is ever in a tool input or output. |
| Who holds the practice wallets? | Nana's server. Each user's devnet wallet is derived from a server seed, so beginners need nothing installed. It holds only demo dollars on devnet. Real money (mainnet) would use the person's own wallet through Solana Pay. That path is built but switched off for this hackathon. |
| Who settles markets? | Nana's keeper, as a **trusted resolver** (the pm-AMM market authority is Nana's key, not a program-derived account). It reads the Pyth price for the exact closing second, refuses stale or uncertain prices, and publishes the price, the confidence band, the publish time, the Pyth URL, a SHA-256 of the raw response and the transaction for every market (`/m/:id`). If the chain already shows a different result, Nana never overwrites it and flags it for a human. |
| What can go wrong? | A late or wide Pyth price delays settlement; it never guesses. If the candle source is down, markets open at 50/50 and explanations fall back to a Pyth-only read. |

## Architecture

```mermaid
graph LR
  U["Person in Claude / ChatGPT"] -->|MCP over HTTPS + OAuth| W["apps/web (Next.js)<br/>/t/:id · /markets · /dashboard"]
  W -->|"proxies /mcp, /api"| S["apps/server (Express)<br/>MCP tools + REST"]
  B["Browser"] -->|"Confirm bet"| W
  S --> K["Keeper (in-process)<br/>hourly markets + settlement"]
  S --> BR["packages/brain<br/>trend · volatility · chance"]
  S -->|"swaps, signed by practice wallet<br/>fees paid by treasury"| P["pm-AMM program (devnet)"]
  K -->|"create · resolve · claim"| P
  K -->|"price at close"| PY["Pyth Benchmarks / Hermes"]
  BR -->|"hourly candles"| CB["Coinbase public API"]
  S --> DB[("Postgres<br/>markets · intents · trades · evidence")]
```

- **apps/web:** the one public origin. Landing, connect guide, sign-in and consent screens, dashboard, the `/t/:id` confirm page, and the public market pages. It proxies `/mcp`, `/api` and `/.well-known` to the server, so OAuth cookies and MCP share one origin.
- **apps/server:** the MCP tools (`src/mcp/tools`), the REST API for the web app, Better Auth, and the Learn services (practice wallets, quotes by simulation, buys and sells, results, claims).
- **Keeper (`src/jobs`):** every 5 minutes it makes sure the next hourly market exists for each coin; every minute it settles closed markets from Pyth.
- **packages/brain:** indicators and the probability model, pure and unit-tested.
- **packages/chain:** pm-AMM transaction building and simulation, plus Pyth on-chain reads.
- **packages/copy:** every user-facing sentence, checked against a forbidden-word list.

## Flowchart

```mermaid
sequenceDiagram
  participant P as Person (chat)
  participant AI as Claude / ChatGPT
  participant N as Nana server
  participant T as /t/:id page
  participant C as Solana devnet (pm-AMM)
  participant Py as Pyth
  P->>AI: What's SOL doing this hour?
  AI->>N: list_markets, explain_market
  N->>Py: live price
  N-->>AI: price vs line, trend, typical move, odds, not advice
  P->>AI: Put 5 on yes
  AI->>N: create_trade_link
  N->>C: simulate the swap (exact quote)
  N-->>AI: summary + /t/:id link (10 min)
  P->>T: open link
  T->>N: re-quote
  P->>T: Confirm bet
  T->>N: confirm (seen shares)
  alt shares dropped more than 2%
    N-->>T: new numbers, confirm again
  else ok
    N->>C: swap from practice wallet
    N-->>T: Done + Solscan link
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
| Frontend | Next.js 16, React 19, Tailwind CSS, Solana Wallet Adapter, TradingView Lightweight Charts |
| Backend | Node 24, Express 5, TypeScript (strict), Drizzle ORM, Postgres, Redis |
| AI / agent | MCP (`@modelcontextprotocol/server` v2, Streamable HTTP), MCP Apps widgets, Better Auth (OAuth 2.1, MCP plugin) |
| Blockchain | Solana devnet, pm-AMM (`@pm-amm/sdk` 0.2.0, program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`), Pyth Hermes and Benchmarks, `@solana/web3.js` 1.98 |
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
pnpm --filter "./packages/*" build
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
| `NANA_DEV_AUTH` | Local tests only: accept `Bearer dev:<userId>` on `/mcp` | No |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email sign-in codes | No |

Web (`apps/web/.env.local`): `NANA_API_URL` (the server, read at build time) and `APP_URL`.

**Run locally**

```bash
cd apps/server && npx tsx --env-file=.env src/index.ts    # http://localhost:8787
cd apps/web && npx next dev -p 3000                       # http://localhost:3000
```

## Project structure

```text
apps/
  server/        MCP tools, REST API, auth, Learn services, keeper jobs
    src/mcp/tools/   list_markets, explain_market, quote_bet, create_trade_link, get_positions, ...
    src/jobs/        hourly.ts (markets), settle.ts (Pyth settlement), keeper.ts
    src/services/    learn.ts, trade-links.ts, intents.ts, markets.ts
  web/           Next.js app: /, /connect, /dashboard, /t/[id], /markets, /m/[id]
  widgets/       MCP Apps cards
packages/
  brain/         indicators + probability model (tested)
  chain/         pm-AMM + Pyth helpers
  copy/          every user-facing string
  core/          money math, limits, intent state machine
  db/            Drizzle schema + migrations
  config/        env schema, feeds, limits
scripts/         learn-flow.ts (judge path), settle-now.ts, smoke tests, setup
docs/            PRD.md, LAUNCH.md, spikes.md
```

## Deployment

- **Hosting:** Railway project with four services: `web` (`Dockerfile.web`), `server` (`Dockerfile.server`, migrations run at boot, `KEEPER_ENABLED=true`), Postgres and Redis. The web service reaches the server on Railway's private network.
- **On-chain (devnet):** pm-AMM program [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet); demo-dollar mint [`HUof9WyipUEpQpn6EpVfZysUEkrZp8L3esaPtka1bPwS`](https://solscan.io/token/HUof9WyipUEpQpn6EpVfZysUEkrZp8L3esaPtka1bPwS?cluster=devnet). Every market's account and its create and resolve transactions are linked from `/m/:id`.

## MCP tools

| Tool | Input | Does |
|---|---|---|
| `nana_start` | — | Sets up the practice wallet (1,000 demo dollars), explains how Nana works, links the dashboard |
| `list_markets` | `asset?`, `status?` | Open (or settled) markets with live odds |
| `get_market` | `market_id` | Rules, odds, and once settled the evidence |
| `explain_market` | `market_id` | Pyth price compared with the line, time left, trend, typical move, chart chance compared with market odds, not-advice line |
| `quote_bet` | `market_id`, `side`, `amount` | Exact fee, shares, win amount, loss amount and price impact (simulated) |
| `create_trade_link` | `market_id`, `side`, `amount` | `/t/:id` link and plain summary. **Never places the bet** |
| `get_positions` | — | Open bets, plus results with payout, Pyth price and proof |
| `claim_winnings` | — | Pays any winnings the automatic payout missed |
| `get_learn_money` | — | Daily top-up back to the starting amount |
| `perp_check` | `asset`, `direction`, `leverage` | Liquidation price and move size (calculator only) |
| `analyze_chart`, `get_brain_track_record` | — | Full chart read; the brain's score compared with the market |

Example: `create_trade_link {"market_id":"sol-1h-20261206-1500-learn","side":"yes","amount":5}` returns `https://…/t/<uuid>`.

## Roadmap

- [x] Hourly pm-AMM markets for SOL, BTC and ETH with Pyth settlement and stored proof
- [x] MCP server for Claude and ChatGPT with OAuth and guest sign-in
- [x] Chat → link → confirm → settle → "did I win?" on devnet
- [x] Public market pages with resolution proof; perps liquidation calculator
- [ ] Settlement trust-minimized: market authority as a program PDA that only resolves from a verified Pyth account
- [ ] Bring-your-own wallet (Phantom on devnet) on the confirm page
- [ ] Real money on mainnet through Solana Pay (built, switched off), then live perps through Jupiter
- [ ] Odds history charts and a Learn leaderboard

## Contributing

1. Create a branch from `main` (`git checkout -b feat/my-change`).
2. Keep every user-facing string in `packages/copy`, money as bigint micro-units, and `@solana/web3.js` on 1.98.x.
3. Run `pnpm lint && pnpm typecheck && pnpm test` and open a pull request.

## License

_Add a license_

## Team and acknowledgements

- Built by [@mrfomoweb3](https://github.com/mrfomoweb3) and _add teammate_.
- Solana Foundation "Perps and Prediction Markets" hackathon, including the pm-AMM bounty.
- Thanks to pm-AMM, Pyth Network, the Model Context Protocol, Better Auth and Railway.
