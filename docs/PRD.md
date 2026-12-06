# Nana: PRD (Hackathon V1)

**Hackathon:** Solana Foundation "Perps and Prediction Markets", main track, plus the pm-AMM bounty as a bonus
**Deadline:** Tue Dec 8, 2026, 4:00pm ET (9:00pm WAT). **Our target is to submit by 12:00pm ET (5:00pm WAT).**
**Network:** Solana devnet only. Mainnet is the stated next step, not part of this build.
**Rule:** everything here is built during the hackathon. The README must say what is new.

---

## 1. One-liner

Jupiter lets AI trade for people who already trade. Nana teaches beginners. You ask Claude or ChatGPT what a market is doing, Nana explains it in plain English, and you place a free devnet bet on a price market that settles itself from Pyth.

## 2. The problem and the user

- **User:** a curious beginner who already uses Claude or ChatGPT and has never traded. They are put off by wallets, charts and jargon, and they are afraid of losing money.
- **Problem:** today, the first step into prediction markets is real money plus a confusing interface. Also, many markets are resolved by a person, and users have to trust that person.
- **Why Solana:** fast, cheap transactions make hourly markets and $1 practice bets practical. pm-AMM and Pyth both run on Solana.

## 3. What we demo (the judge path, under 2 minutes)

1. In Claude, the user types: "What's SOL doing? Should I bet it goes up this hour?"
2. Nana lists the live hourly markets ("SOL above $X at 15:00 UTC?") with current odds.
3. Nana gives a short plain-English read: trend, volatility and the odds, with no promises.
4. The user says "put 5 on yes". Nana replies with a trade link.
5. The approval page shows a plain summary ("You're betting 5 practice USDC that SOL is above $X at 15:00. If it's right you get ~9.4. If it's wrong you lose 5."), re-checks the price, and the user signs with a burner wallet (no install) or with Phantom on devnet.
6. The keeper resolves the market from Pyth when the hour ends. The user asks "did I win?" and Nana shows the result, payout and transaction link.

## 4. Scope

### Must ship
- **M1. Price markets engine:** a keeper creates rolling hourly up/down markets for SOL, BTC and ETH on pm-AMM (devnet), with the strike set to the Pyth price at creation. A resolver settles each market from the Pyth price at expiry.
- **M2. MCP server:** remote HTTPS (Streamable HTTP), addable to Claude as a custom connector and to ChatGPT through developer mode. Tools are listed in section 6.
- **M3. Approval page:** `/t/:id` shows a plain summary, re-checks the live price and odds, then signs and sends. The AI never signs.
- **M4. Learn mode:** a burner wallet is created in the browser and funded by our faucet with devnet SOL plus practice collateral. Judges can try it with nothing installed.
- **M5. Simple advice:** trend (EMA), volatility and distance to strike, computed in code from Pyth and compared with the market odds. The output is 2–3 plain sentences with a "not financial advice" line.

### Should ship (only if must-ship is done by Monday 6pm WAT)
- S1. A public market page (`/m/:id`) with odds history and resolution proof (Pyth price, publish time, tx).
- S2. A Learn leaderboard (burner wallet nicknames, practice P&L).
- S3. A perps advice card: "If you opened a 3x long on SOL, here's where you'd be liquidated." This is a calculation only, with no execution.

### Cut from V1 (put these on the README roadmap)
- Live perps execution (Jupiter Perps is mainnet only)
- Real-money mode on mainnet
- Event markets (they need a human resolver)
- Private mode
- Family/teacher console, sign-in system
- Public advice track-record page (two days of data proves nothing)

## 5. Architecture

```
Claude / ChatGPT
      │  MCP (Streamable HTTP)
      ▼
apps/server  (Node + TS, one service on Railway or Fly)
  ├─ /mcp            MCP tools
  ├─ /api/*          REST for the web app (markets, quotes, trade intents, faucet)
  ├─ keeper          cron loop: create hourly markets, resolve expired ones
  ├─ advice          Pyth candles → EMA / volatility → plain text
  └─ db              SQLite (Drizzle): markets, trade_intents, burner_wallets, resolutions
      │
      ├─ pm-AMM program (devnet)  via its SDK / IDL
      └─ Pyth (Hermes for live prices, Benchmarks for candles)

apps/web  (Next.js on Vercel)
  ├─ /t/:id    approval + signing (burner or Phantom devnet)
  ├─ /m/:id    market page (S1)
  ├─ /learn    get a burner wallet + practice funds
  └─ /         landing: one-line pitch, "Add to Claude" instructions, demo video
```

**Key choices**
- TypeScript everywhere. `@modelcontextprotocol/sdk` for MCP, `@solana/web3.js` plus Anchor for transactions, Wallet Adapter for Phantom.
- The server builds unsigned transactions. The browser signs them. The keeper key only creates and resolves markets and never touches user funds.
- **Resolver trust:** if a pm-AMM market's authority can be a PDA of our own program that only resolves from a verified Pyth account, do that. If not, the keeper is a trusted resolver that reads Pyth, and the README and pitch say so plainly, with the Pyth price and publish time published for every resolution.

## 6. MCP tools

| Tool | Input | Output |
|---|---|---|
| `list_markets` | `asset?` (SOL/BTC/ETH), `status?` (open/resolved) | Markets with question, strike, expiry, yes/no odds, liquidity, link |
| `get_market` | `market_id` | Full market detail plus the live Pyth price and distance to strike |
| `explain_market` | `market_id` | Plain-English advice (M5) plus a risk line |
| `quote_bet` | `market_id`, `side` (yes/no), `amount` | Expected shares, price impact, payout if right, loss if wrong |
| `create_trade_link` | `market_id`, `side`, `amount`, `wallet?` | `/t/:id` URL and summary text. **Never signs.** |
| `get_positions` | `wallet` | Open and settled positions, P&L, claimable payouts |
| `claim_link` | `wallet`, `market_id` | Approval link to claim winnings |
| `learn_start` | — | `/learn` link and a 3-line "how this works" |

Every tool response includes `network: "devnet"` and a short plain-English `summary` field so the chat model can repeat it as-is.

## 7. Data model (SQLite)

- `markets`: id, pm_amm_address, asset, pyth_feed_id, strike, created_at, expires_at, status, resolved_price, resolved_publish_time, outcome, resolve_tx
- `trade_intents`: id, market_id, side, amount, wallet, quote_json, status (pending/signed/expired/failed), tx_sig, created_at, expires_at (10 min)
- `burner_wallets`: pubkey, nickname, funded_at, faucet_tx (no private keys on the server)
- `advice_log`: market_id, created_at, inputs_json, text (kept now for a track record later)

## 8. Keeper rules

- Every hour at :00 UTC, for each asset: read the Pyth price, then create a market "ASSET above STRIKE at next :00", where STRIKE is the current price rounded to a sensible tick.
- Seed liquidity from the keeper wallet (devnet collateral).
- At expiry plus 30 seconds: read the Pyth price whose publish time is closest to expiry and at or after it, resolve, and store the proof.
- The keeper is idempotent: on restart it catches up on any missed creates and resolves.
- Failures are logged, retried 3 times, then shown as "resolving delayed" in the UI. Never resolve on a stale price (older than 60 seconds) or one with wide confidence.

## 9. Approval page rules

- Show the summary in one sentence a beginner can read, with the payout and the loss amount in bold.
- Re-quote on load and again right before signing. If odds moved by more than 2%, show the new numbers and ask for a confirm.
- The intent expires after 10 minutes, or when the market closes trading (5 minutes before expiry).
- After sending: show the tx link and "Ask Nana 'did I win?' after HH:00".

## 10. Checks to do FIRST (Sunday morning, before writing features)

1. Read the pm-AMM SDK/IDL and builder kit (predict-pm-amm.dev, /hackathon.md). Can we create, trade and resolve on devnet from a script? Which collateral mint does it use, and can we mint practice collateral to burners?
2. Can a market's authority be a PDA (section 5, resolver trust)?
3. Do Pyth price reads work cleanly on devnet (Hermes plus on-chain price account) for SOL, BTC and ETH?
4. Does a hello-world remote MCP server connect in Claude (custom connector) and ChatGPT (developer mode)?

If check 1 fails by Sunday 2pm WAT, fall back to a minimal binary market program of our own and give up the pm-AMM bounty. The main track still works.

## 11. Timeline (WAT)

| When | Person A: chain + keeper + web | Person B: MCP + advice + content |
|---|---|---|
| Sun AM | Checks 1–3: script that creates, trades and resolves one market | Check 4: MCP hello world live over HTTPS |
| Sun PM | Keeper loop + DB + REST API | `list_markets`, `get_market`, `quote_bet`, `explain_market` |
| Sun night | Approval page with burner signing | `create_trade_link`, `get_positions`, `claim_link` |
| Mon AM | Phantom devnet signing, `/learn` faucet | End-to-end test in Claude and ChatGPT |
| Mon PM | Should-ship items, if green | README, architecture diagram, landing page |
| Mon night | Bug bash, both of us | Record the demo video (under 2 min) |
| Tue AM | Fixes only | Review top rival submissions, then polish the pitch |
| Tue 5pm | **Submit** | |

## 12. Definition of done

- A new user can follow the README, add the MCP URL in Claude, and in under 3 minutes go from question, to bet, to resolution, to "did I win?".
- At least 24 hours of markets created and resolved automatically, with proof stored for each one.
- No private key ever goes through the MCP server or the chat.
- Public repo, live URL, demo video, and a README with "what's new in this hackathon" and "trust model".

## 13. Risks

| Risk | Mitigation |
|---|---|
| pm-AMM SDK blocks us | Check 1 deadline, then fall back to our own minimal program |
| ChatGPT connector setup is fiddly | Lead the demo with Claude, show ChatGPT as secondary |
| Pyth stale or wide price at expiry | Delay resolution, show it in the UI, never guess |
| Judges compare us to Jupiter MCP | Pitch beginners + learn mode + self-settling markets, not "first AI trading" |
| Running out of time | Drop S1–S3 first, then M5 advice falls back to a one-line "price vs strike" |

---

## Appendix: kickoff prompt for Claude Code

> Read PRD.md. We are building Nana V1 as a pnpm monorepo with `apps/server` (Node 20 + TypeScript, MCP over Streamable HTTP with @modelcontextprotocol/sdk, Drizzle + SQLite, keeper loop) and `apps/web` (Next.js App Router, Solana Wallet Adapter, devnet). Start with section 10 checks only: (1) a script in `apps/server/scripts/pmamm-smoke.ts` that creates, trades and resolves one pm-AMM market on devnet using a Pyth price, and (2) a minimal MCP server exposing a `ping` tool that I can deploy and add to Claude as a custom connector. Before coding, fetch the pm-AMM docs at predict-pm-amm.dev and its hackathon.md, and tell me which SDK/IDL and collateral mint you'll use. Don't build any other features until both checks pass.
