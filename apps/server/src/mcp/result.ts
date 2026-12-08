/** Tool result helpers: every tool returns text (≤1200 chars, mode banner first) + structuredContent (§8). */
import type { CallToolResult } from "@modelcontextprotocol/server";
import { banner, errorText, money, type ErrorCode, type Mode } from "@nana/copy";

const MAX_TEXT = 1200;

/** JSON-safe: bigint → string. */
export function jsonSafe<T>(v: T): unknown {
  return JSON.parse(JSON.stringify(v, (_k, x: unknown) => (typeof x === "bigint" ? x.toString() : x)));
}

export function ok(mode: Mode, lines: string[], structured: Record<string, unknown>): CallToolResult {
  let text = [banner(mode), ...lines].join("\n");
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT - 1)}…`;
  return {
    content: [{ type: "text", text }],
    structuredContent: jsonSafe({ mode, ...structured }) as Record<string, unknown>,
  };
}

/** Plain-language error. Bigint money vars are formatted for the mode. */
export function fail(mode: Mode, code: ErrorCode, vars: Record<string, string | number | bigint> = {}): CallToolResult {
  const v: Record<string, string | number> = {};
  for (const [k, x] of Object.entries(vars)) v[k] = typeof x === "bigint" ? money(x, mode) : x;
  const text = `${banner(mode)}\n${errorText(code, v)}`;
  return { isError: true, content: [{ type: "text", text }], structuredContent: { mode, errorCode: code, message: errorText(code, v) } };
}
