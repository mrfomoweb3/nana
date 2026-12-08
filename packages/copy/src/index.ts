/**
 * Every user-facing string lives here (§16). Short sentences. No hype.
 * A test (index.test.ts) scans this file for forbidden words.
 */

export * from "./brain.js";
export * from "./chat.js";
import { NOT_ADVICE, chat } from "./chat.js";
export * from "./web.js";

export type Mode = "learn" | "real";

export const FORBIDDEN_WORDS = ["guaranteed", "risk-free", "sure thing", "can't lose", "invincible"] as const;

export const banner = (mode: Mode): string =>
  mode === "learn" ? "🧪 Learn mode — demo money" : "💵 Real money";

export const NOT_A_PROMISE = "This is a chart guide, not a promise. Charts can't see news." as const;
export const CHART_CANT_SEE_NEWS = "The chart can't see news.";
export const NO_CHART_FOR_EVENT = "Nana has no chart for this — it's your call.";
export const PRACTICE_PERPS_LABEL = "Practice perps — simulated with live prices, not on-chain.";
export const PRACTICE_FEE_LABEL = "practice fee, similar to real perps";
export const SETTLER_HONESTY = "Nana is the settler for this market. Here is the evidence.";

export const PRIVATE_MODE_NOTICE =
  "Private mode hides how much you send to another Nana private account. It does not hide that you added money, where you cash out, or your trades. Solana does not hide who paid whom.";

export const SERVER_INSTRUCTIONS =
  "Nana teaches beginners to trade prediction markets on Solana. Right now everything is Learn mode: demo money on Solana devnet. Nana runs hourly price markets (SOL, BTC, ETH: \"above $X at HH:00 UTC?\") that settle themselves from the Pyth price. Flow: list_markets → explain_market (plain read of trend, volatility and odds) → quote_bet → create_trade_link. You never place trades: create_trade_link shows a bet card in the chat with a Confirm button only the person can press (if no card appears, give them the link; they confirm on that page). Never call trade_link_confirm yourself. When the person asks for a chart, price action or \"how is SOL/BTC/ETH doing\", call analyze_chart (pass market_id when it is about a market): it shows an interactive TradingView chart card they can zoom and switch between 1H/4H/1D; then explain it in a few plain sentences. Never call chart_view yourself. my_profile shows (and on first use creates) the person's practice wallet and profile; it is the same profile in every chat and on the web, and get_sync_code moves it to another chat. After the hour, get_positions answers \"did I win?\" with the payout and proof. Use Nana's numbers exactly; never invent prices or odds. Short, plain sentences. Analysis is a guide, not a promise, and not financial advice. If the user seems to be a child, keep it gentle and in demo money.";

/** Money formatting. Real: "$5.00". Learn: "5 demo dollars". Input is micro-units. */
export function money(micro: bigint, mode: Mode): string {
  const neg = micro < 0n;
  const abs = neg ? -micro : micro;
  const cents = (abs + 5_000n) / 10_000n; // round half up to cents
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, "0");
  const sign = neg ? "-" : "";
  if (mode === "real") return `${sign}$${whole.toLocaleString("en-US")}.${frac}`;
  const n = frac === "00" ? whole.toLocaleString("en-US") : `${whole.toLocaleString("en-US")}.${frac}`;
  return `${sign}${n} demo dollar${n === "1" ? "" : "s"}`;
}

/** "Wed 3 Dec, 16:00 UTC" — always UTC so the page, wallet and chat agree. */
export function utcShort(d: Date): string {
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(d);
  return `${day.replace(/,/g, "")}, ${time} UTC`;
}

/** Solana Pay `message` shown inside the wallet (§7.3): "Buy YES $5.00 · <question> · ends Wed 3 Dec, 16:00 UTC". */
export function payMessage(a: { side: "yes" | "no"; amountIn: bigint; question: string; closesAt: Date; mode: Mode }): string {
  return `Buy ${a.side.toUpperCase()} ${money(a.amountIn, a.mode)} · ${a.question} · ends ${utcShort(a.closesAt)}`;
}

/** Shares are 6-decimal tokens that pay $1 each if right. "7.65 shares" */
export function shares(micro: bigint): string {
  const hundredths = micro / 10_000n;
  return `${(hundredths / 100n).toLocaleString("en-US")}.${(hundredths % 100n).toString().padStart(2, "0")} shares`;
}

/** "about 40 out of 100 (40%)" */
export function odds(p: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
  return `about ${pct} out of 100 (${pct}%)`;
}

export function rulesText(a: { yesMeans: string; noMeans: string; sources: string; resolveAfter: string }): string {
  return `YES wins if ${a.yesMeans}. NO wins if ${a.noMeans}. Nana checks ${a.sources} after ${a.resolveAfter}. If it is still unclear 72 hours later, NO wins. This rule was fixed before trading started.`;
}

export type ErrorCode =
  | "PRICE_MOVED"
  | "MARKET_EXPIRED"
  | "MARKET_NOT_EXPIRED"
  | "INSUFFICIENT_BALANCE"
  | "INSUFFICIENT_LIQUIDITY"
  | "LIMIT_HIT"
  | "PER_TRADE_LIMIT"
  | "INTENT_EXPIRED"
  | "INTENT_USED"
  | "WRONG_WALLET"
  | "RPC_BUSY"
  | "PAUSED"
  | "CHILD_REAL"
  | "GEO_BLOCKED"
  | "REAL_GATE"
  | "CHART_LATE"
  | "NOT_FOUND"
  | "TOO_MANY_PENDING"
  | "TOO_MANY_POSITIONS"
  | "BELOW_MIN"
  | "LEVERAGE_RANGE"
  | "RAISE_LIMIT_VIA_WEB"
  | "SELF_EXCLUDED"
  | "LESSON_REQUIRED"
  | "RATE_LIMITED"
  | "BAD_WALLET"
  | "BAD_AMOUNT"
  | "BAD_NICKNAME"
  | "BAD_SYNC_CODE"
  | "WORLD_OFF"
  | "WORLD_FAILED"
  | "WORLD_TAKEN"
  | "INTERNAL";

type Vars = Record<string, string | number>;
const fill = (s: string, v: Vars = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`));

const ERRORS: Record<ErrorCode, string> = {
  PRICE_MOVED: "The price moved while you were deciding. Ask me for a fresh quote.",
  MARKET_EXPIRED: "This market has closed. Want to see open ones?",
  MARKET_NOT_EXPIRED: "This market hasn't finished yet.",
  INSUFFICIENT_BALANCE: "You don't have enough {unit}. You have {have}.",
  INSUFFICIENT_LIQUIDITY: "This market is too small for that amount. Try a smaller amount.",
  LIMIT_HIT: "That's over your daily limit of {cap}. You have {left} left today.",
  PER_TRADE_LIMIT: "That's more than {max} for one trade. Try a smaller amount.",
  INTENT_EXPIRED: "That approval link expired. Ask me again and I'll make a new one.",
  INTENT_USED: "That approval link was already used. Ask me for the trade status.",
  WRONG_WALLET: "Please approve with the wallet you linked: {wallet}.",
  RPC_BUSY: "The network is busy. Nothing was spent. Try again in a minute.",
  PAUSED: "Trading is paused for safety. Your money is safe.",
  CHILD_REAL: "Real money is for grown-ups. Let's keep practising — you're doing great.",
  GEO_BLOCKED: "Real-money trading isn't available where you are. Learn mode still works.",
  REAL_GATE: "Real money needs a quick setup first. Open this page to finish it: {url}",
  CHART_LATE: "Chart data is late, try again soon.",
  NOT_FOUND: "I couldn't find that. Want to see what's open?",
  TOO_MANY_PENDING: "You already have {n} approvals waiting. Approve or cancel one first.",
  TOO_MANY_POSITIONS: "You have {n} open positions. That's the most allowed. Close one first.",
  BELOW_MIN: "The smallest amount is {min}.",
  LEVERAGE_RANGE: "Leverage must be between 1.1x and 2x.",
  RAISE_LIMIT_VIA_WEB: "I can only lower your limit. To raise it, use your settings page: {url}. It takes effect after 24 hours.",
  SELF_EXCLUDED: "You paused real money until {until}. Learn mode still works.",
  LESSON_REQUIRED: "Finish lesson {lesson} first. It takes about two minutes.",
  RATE_LIMITED: "That's a lot of requests. Please wait a minute and try again.",
  BAD_AMOUNT: "Please enter an amount like 5 or 2.50.",
  BAD_NICKNAME: "Pick a nickname with letters, numbers or emoji, up to 20 characters.",
  BAD_SYNC_CODE: "That code didn't work. Codes last 10 minutes and work once. Get a new one from your Nana profile.",
  WORLD_OFF: "Human check with World ID isn't switched on yet.",
  WORLD_FAILED: "World ID couldn't confirm that. Nothing changed. Please try again from World App.",
  WORLD_TAKEN: "This World ID already backs another Nana profile. One person, one profile. Use a sync code to open that profile here.",
  BAD_WALLET: "That doesn't look like a Solana wallet address. Please try again from your wallet app.",
  INTERNAL: "Something went wrong on our side. Nothing was spent. Please try again.",
};

export function errorText(code: ErrorCode, vars?: Vars): string {
  return fill(ERRORS[code], vars);
}

/** Map pm-AMM anchor error names (from mapAnchorError) to our codes. */
export function codeFromPmAmmError(name: string | undefined): ErrorCode {
  switch (name) {
    case "SlippageExceeded":
      return "PRICE_MOVED";
    case "MarketExpired":
      return "MARKET_EXPIRED";
    case "MarketNotExpired":
      return "MARKET_NOT_EXPIRED";
    case "InsufficientBalance":
      return "INSUFFICIENT_BALANCE";
    case "InsufficientLiquidity":
      return "INSUFFICIENT_LIQUIDITY";
    default:
      return "INTERNAL";
  }
}

export const ALL_STRINGS_FOR_LINT = (): string[] => [
  ...Object.values(ERRORS),
  NOT_A_PROMISE,
  CHART_CANT_SEE_NEWS,
  NO_CHART_FOR_EVENT,
  PRACTICE_PERPS_LABEL,
  SETTLER_HONESTY,
  PRIVATE_MODE_NOTICE,
  SERVER_INSTRUCTIONS,
  NOT_ADVICE,
  ...chat.start.how,
  chat.claim.none,
];
