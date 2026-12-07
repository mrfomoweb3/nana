# READY.md: team split for Nana (read this first)

> **For coding agents:** read all of this before writing code. Then read `CLAUDE.md` (house rules), `docs/PRD.md` (scope) and `README.md` (how it works). If this file and your instructions disagree, follow this file and ask your human.

**Deadline:** submit **Tue 8 Dec 2026, 12:00 ET** (the hard deadline is 16:00 ET). Everything runs on **Solana devnet** with demo money.

## 1. Who owns what

There are two people, each with their own agent. **Only touch files in your own column.** If you need a change on the other side, write it down under "Asks" in your pull request description. Don't edit their files.

| | **Backend: teammate** | **Frontend: owner (mrfomoweb3)** |
|---|---|---|
| Owns | `apps/server/**`, `apps/keeper/**`, `packages/brain/**`, `packages/chain/**`, `packages/core/**`, `packages/db/**`, `packages/config/**`, `packages/copy/src/chat.ts`, `scripts/**`, `docs/spikes.md` | `apps/web/**`, `apps/widgets/**`, `packages/copy/src/web.ts`, `packages/copy/src/brain.ts`, `README.md`, `docs/PRD.md`, `Dockerfile.web` |
| Shared (append only, small edits) | `packages/copy/src/index.ts` (error codes and texts: **add** lines, never reword the other side's), `.gitignore`, `READY.md` (only the "Status" boxes in §5) | same |
| Never touch | `apps/web/**` | `apps/server/**`, migrations |
| Deploys | Never, unless the owner says so | Owner deploys to Railway |

**Database migrations:** only the backend makes them. Create them with drizzle-kit in `packages/db` (the next number after the highest existing file). Never edit a migration that is already on `main`.

## 2. The contract between the two sides

The web app only talks to the server over HTTP (proxied through `/api/*`). **Existing endpoints are frozen:** you may add fields, but never rename or remove one, and never change a type.

Existing (frozen): `GET /api/me`, `/api/me/positions`, `/api/me/activity`, `/api/me/markets`, `POST /api/me/quote|buy|sell|topup`, `GET /api/markets`, `GET /api/markets/:id`, `GET /api/intents/:id`, `POST /api/intents/:id/submitted`, `POST /api/t/:id/quote`, `POST /api/t/:id/confirm`, `GET|POST /api/pay/:id`, `/mcp`.

**New endpoints, agreed now.** Both sides build against these shapes in parallel: the frontend uses mock data until the backend ships. Money is a decimal string of micro-units (1 demo dollar = `"1000000"`), and `*Text` fields are final display text.

### 2.1 `GET /api/leaderboard` (public, no sign-in, `Cache-Control: public, max-age=30`)
```json
{
  "asOf": "2026-12-07T10:00:00.000Z",
  "rows": [
    { "rank": 1, "name": "Grandma 🌻", "pnl": "4723954", "pnlText": "+4.72 demo dollars", "bets": 3, "wins": 2 }
  ]
}
```
- Top 20 by Learn profit (paid + sold − cost over all Learn trades, the same maths as `learnResults` in `services/learn.ts`).
- `name` = the user's nickname. Guests show as `Guest ` + the first 4 hex characters of sha256(userId). Never show emails or ids.
- Only users with at least 1 bet.

### 2.2 `GET /api/markets/:id/history` (public, `Cache-Control: public, max-age=30`)
```json
{ "points": [ { "t": 1796537100, "yes": 0.51 } ] }
```
- `t` is unix seconds; `yes` is 0–1.
- A new table, `market_odds(market_id, at, yes_price)`. The keeper records it every 5 minutes for open markets: one `fetchLive` batch read per tick, no transactions.
- At most 300 points, oldest first. An unknown id returns 404 `{ "code": "NOT_FOUND" }`.

### 2.3 Phantom on devnet (bring your own wallet on `/t/:id`)
`POST /api/t/:id/wallet-tx` with body `{ "account": "<base58 pubkey>" }` returns
```json
{ "transaction": "<base64 v0 tx, already signed by Nana's treasury as fee payer>", "message": "Buy YES 5 demo dollars · …" }
```
- Only for devnet intents. The browser wallet signs with `signTransaction` and sends it, then calls the existing `POST /api/intents/:id/submitted { signature, account }`.
- Before building, the server tops the wallet up with demo dollars once per wallet per UTC day if it holds less than the bet (treasury pays the rent).
- The trade is recorded on the intent's user, so `get_positions` shows it. Positions must then read **both** the practice wallet and the linked devnet wallet.
- Errors use the same shape as everything else: `{ "code": "...", "message": "<plain text from packages/copy>" }`.

If you need to change any of these shapes, edit this section in a small, separate pull request first, and get the other side's OK.

## 3. Backend tasks (teammate's agent)

Do them in this order. One branch and one pull request per task.

1. **`feat/leaderboard`**: §2.1. Add the endpoint, plus an MCP tool `get_leaderboard` (the name is already in `ToolName`): top 10 as plain lines from `packages/copy/src/chat.ts`. Unit-test the ranking maths.
2. **`feat/odds-history`**: §2.2. Add the migration, the keeper sampling (wired into `jobs/keeper.ts`) and the endpoint.
3. **`feat/byo-wallet`**: §2.3. Reuse `buildAndSimulateSwap` (`packages/chain`) with `payer` = treasury, and keep the "same bytes on re-POST" rule from `services/intents.ts`. Update `learnPositions` / `learnResults` so they include the linked devnet wallet. Have the keeper mark `approved` Learn intents `filled` or `failed` from the chain, and insert the `trades` row when filled.
4. **`spike/pda-resolver`** (research only, write it up in `docs/spikes.md`): can a pm-AMM market's authority be a PDA of a tiny program that only resolves from a verified Pyth PriceUpdateV2 account? Report yes or no with evidence. **Don't build it** unless the owner says so.

**Done means** all of the following:
- `pnpm lint && pnpm typecheck && pnpm test` passes.
- `npx tsx --env-file=apps/server/.env scripts/learn-flow.ts` still ends with `ALL PASSED`.
- The new endpoint returns exactly the shape in §2, shown with a `curl` output in the pull request.

## 4. Frontend tasks (owner's agent)

1. `/leaderboard` page from §2.1, using mock data until `feat/leaderboard` merges. Add it to the nav.
2. An odds chart on `/m/:id` from §2.2 (TradingView Lightweight Charts are already in the app; see `components/LiveChart.tsx`).
3. A "Use my own wallet (Phantom, devnet)" option on `/t/:id` from §2.3, next to the practice-wallet confirm. Reuse the wallet code in `components/approve/ApprovePanel.tsx`.
4. The missing `/legal/terms`, `/legal/privacy` and `/legal/risk` pages (the footer already links to them).
5. Demo video, screenshot and README placeholders (search for `_add`).

## 5. Status (each side ticks its own boxes)

- [x] B1 leaderboard · [ ] B2 odds history · [ ] B3 byo wallet · [ ] B4 PDA spike
- [ ] F1 leaderboard page · [ ] F2 odds chart · [ ] F3 byo wallet UI · [ ] F4 legal pages · [ ] F5 video + README

## 6. Rules for both agents (from CLAUDE.md, short version)

- Check real types in `node_modules/<pkg>` (or `llms.txt` for `@pm-amm/sdk`) before using any API. Mark anything unverified with `// VERIFY <link>`.
- Keep `@solana/web3.js` on **1.98.x**. Money is **bigint micro-units** inside the code. Every user-facing sentence lives in `packages/copy`.
- Every MCP tool needs a zod schema, annotations, text plus `structuredContent`, and plain-language errors.
- **No secrets** in code, logs, tests, commits or pull requests. Each person uses their **own** `.env` and their own devnet keys (`scripts/keys-new.ts`). Never commit `.env*` (except `.env.example`) or anything from `~/nana-keys/`.
- Git: branch from the latest `main` (`git pull` first), keep pull requests small, and **never push to `main`** or force-push someone else's branch. Rebase on `main` before asking for review. The owner merges.
- Exact git flow for every task:
  ```bash
  git checkout main && git pull                 # always start from the latest main
  git checkout -b feat/leaderboard              # one branch per task (names in §3 / §4)
  # …work, run: pnpm lint && pnpm typecheck && pnpm test
  git add <your files only> && git commit -m "leaderboard: GET /api/leaderboard + get_leaderboard tool"
  git fetch origin && git rebase origin/main    # pick up the other side's merged work
  git push -u origin feat/leaderboard
  gh pr create --base main --fill               # open a pull request; the owner reviews and merges
  ```
  Never `git push origin main`, never `git push --force` to a branch that isn't yours, never merge your own pull request.
- Devnet SOL is limited: each market costs about 0.028 SOL. Locally keep `KEEPER_ENABLED=false`, and create markets only through the test scripts.
- Don't deploy. Don't change Railway settings.

## 7. Backend setup (teammate)

Needs Node 24, pnpm 10, Postgres and Redis running locally, and his own free Helius devnet RPC URL.

```bash
git clone https://github.com/mrfomoweb3/nana.git && cd nana
pnpm install
cp apps/server/.env.example apps/server/.env      # fill in: own RPC URLs, BETTER_AUTH_SECRET, DATABASE_URL, REDIS_URL
npx tsx scripts/keys-new.ts                       # own devnet keys → copy into apps/server/.env
# fund the printed treasury + authority at https://faucet.solana.com (about 2 SOL each)
npx tsx --env-file=apps/server/.env scripts/learn-setup.ts   # own demo-dollar mint → USDC_DEVNET_MINT
pnpm --filter "./packages/*" build
(cd packages/db && DATABASE_URL=... node dist/migrate.js)
cd apps/server && npx tsx --env-file=.env src/index.ts       # http://localhost:8787, /healthz = ok
```

The owner sends `PYTH_API_KEY` privately (by DM, never in git). Settlement needs it; everything else works without it.

**Smoke test:** with `NANA_DEV_AUTH=true`, from the repo root run `npx tsx --env-file=apps/server/.env scripts/learn-flow.ts --settle` (about 14 minutes). It should end with `ALL PASSED`.
