/** Account types, mode resolution and tool visibility (§4, §8). */

export type AccountType = "guest" | "learner_child" | "adult" | "admin";
export type Mode = "learn" | "real";

export type ToolName =
  | "nana_start"
  | "list_markets"
  | "get_market"
  | "analyze_chart"
  | "explain_market"
  | "quote_bet"
  | "create_trade_link"
  | "trade_link_quote"
  | "chart_view"
  | "trade_link_confirm"
  | "get_positions"
  | "my_profile"
  | "set_nickname"
  | "get_sync_code"
  | "perp_check"
  | "get_quote"
  | "place_prediction"
  | "open_perp"
  | "close_position"
  | "claim_winnings"
  | "get_portfolio"
  | "get_trade_status"
  | "get_brain_track_record"
  | "list_lessons"
  | "get_lesson"
  | "answer_quiz"
  | "get_learn_money"
  | "get_leaderboard"
  | "join_group"
  | "set_limits"
  | "real_mode_setup"
  | "cancel_intent"
  | "private_balance"
  | "private_send";

/** §8: child sessions list only these (trading tools are learn-only for them). */
export const CHILD_TOOLS: readonly ToolName[] = [
  "nana_start",
  "list_markets",
  "get_market",
  "analyze_chart",
  "explain_market",
  "quote_bet",
  "create_trade_link",
  "trade_link_quote",
  "chart_view",
  "trade_link_confirm",
  "get_positions",
  "my_profile",
  "set_nickname",
  "get_sync_code",
  "perp_check",
  "get_quote",
  "place_prediction",
  "open_perp",
  "close_position",
  "get_portfolio",
  "get_trade_status",
  "get_brain_track_record",
  "list_lessons",
  "get_lesson",
  "answer_quiz",
  "get_learn_money",
  "get_leaderboard",
  "join_group",
];

const ALL_TOOLS: readonly ToolName[] = [
  ...CHILD_TOOLS,
  "claim_winnings",
  "set_limits",
  "real_mode_setup",
  "cancel_intent",
  "private_balance",
  "private_send",
];

export type Flags = { FEATURE_GLOAM: boolean; FEATURE_REAL_MODE: boolean };

export function visibleTools(type: AccountType, flags: Flags): ToolName[] {
  if (type === "learner_child") return [...CHILD_TOOLS];
  return ALL_TOOLS.filter((t) => {
    if (t === "private_balance" || t === "private_send") return flags.FEATURE_GLOAM && (type === "adult" || type === "admin");
    if (t === "real_mode_setup" || t === "cancel_intent" || t === "set_limits") return type !== "guest" && flags.FEATURE_REAL_MODE;
    return true;
  });
}

export type UserState = {
  type: AccountType;
  realGateAt: Date | null;
  country: string | null;
  selfExcludedUntil: Date | null;
};

export type ModeDecision = { mode: Mode; ok: true } | { mode: "learn"; ok: false; code: "CHILD_REAL" | "REAL_GATE" | "GEO_BLOCKED" | "SELF_EXCLUDED" | "PAUSED" };

/** Resolve the mode for a request. Children are always learn; real needs the gate. */
export function resolveMode(
  u: UserState,
  requested: Mode | undefined,
  opts: { geoBlocked: readonly string[]; realEnabled: boolean; now: Date },
): ModeDecision {
  if (u.type === "learner_child") return requested === "real" ? { mode: "learn", ok: false, code: "CHILD_REAL" } : { mode: "learn", ok: true };
  if (requested !== "real") return { mode: "learn", ok: true };
  if (u.type === "guest" || !opts.realEnabled || !u.realGateAt) return { mode: "learn", ok: false, code: "REAL_GATE" };
  if (u.country && opts.geoBlocked.map((c) => c.toUpperCase()).includes(u.country.toUpperCase())) return { mode: "learn", ok: false, code: "GEO_BLOCKED" };
  if (u.selfExcludedUntil && u.selfExcludedUntil > opts.now) return { mode: "learn", ok: false, code: "SELF_EXCLUDED" };
  return { mode: "real", ok: true };
}

/** Nickname sanitiser (§13): letters, numbers, emoji, spaces; ≤ 20 chars. Returns null when unusable. */
export function sanitizeNickname(raw: string): string | null {
  const cleaned = raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}‍️ ]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...cleaned].slice(0, 20).join("").trim();
  if (!chars) return null;
  const lower = chars.toLowerCase();
  if (BLOCKED.some((w) => lower.includes(w))) return null;
  return chars;
}

/** Minimal profanity list; extend before public launch. */
const BLOCKED = ["fuck", "shit", "bitch", "cunt", "nigger", "faggot", "slut", "whore", "dick", "pussy"];
