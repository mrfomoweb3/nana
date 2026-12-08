/** Tool registration helper: strict zod input, annotations, optional MCP Apps widget link (§8). */
import { createHash } from "node:crypto";
import type { CallToolResult, McpServer, ToolAnnotations } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import type { ToolName } from "@nana/core";
import type { Deps } from "../deps.js";
import type { Session } from "../session.js";
import { fail } from "./result.js";

export type WidgetName = "market-card" | "chart-card" | "quote-card" | "portfolio-card" | "lesson-card" | "leaderboard-card" | "receipt-card" | "profile-card";
export const widgetUri = (w: WidgetName) => `ui://nana/${w}.html`;

export type ToolCtx = { d: Deps; s: Session };

export type ToolDef<S extends z.ZodObject> = {
  name: ToolName;
  title: string;
  description: string;
  input: S;
  kind: "read" | "write";
  widget?: WidgetName;
  /** MCP Apps visibility ["app"]: only the in-chat card can call it; the model never sees it. Needs widgets. */
  appOnly?: boolean;
  run: (args: z.infer<S>, ctx: ToolCtx) => Promise<CallToolResult>;
};

export const defineTool = <S extends z.ZodObject>(t: ToolDef<S>) => t;

const annotationsFor = (kind: "read" | "write", title: string): ToolAnnotations =>
  kind === "read" ? { title, readOnlyHint: true, openWorldHint: true } : { title, readOnlyHint: false, destructiveHint: false, openWorldHint: true };

export function register<S extends z.ZodObject>(server: McpServer, t: ToolDef<S>, ctx: ToolCtx, widgetsAvailable: boolean): void {
  const cb = async (args: unknown): Promise<CallToolResult> => {
    const started = Date.now();
    try {
      if (t.kind === "write" && ctx.d.env.TRADING_PAUSED) return fail("learn", "PAUSED");
      const res = await t.run(args as z.infer<S>, ctx);
      ctx.d.log.info({ tool: t.name, user: hashId(ctx.s.userId), ms: Date.now() - started, ok: !res.isError }, "tool");
      return res;
    } catch (err) {
      ctx.d.log.error({ tool: t.name, user: hashId(ctx.s.userId), err: err instanceof Error ? err.message : String(err) }, "tool failed");
      return fail("learn", "INTERNAL");
    }
  };
  const config = {
    title: t.title,
    description: t.description,
    inputSchema: t.input.strict(),
    annotations: annotationsFor(t.kind, t.title),
  };
  if (t.appOnly) {
    if (!widgetsAvailable) return; // no card to call it, so don't expose it at all
    registerAppTool(server, t.name, { ...config, _meta: { ui: { visibility: ["app"] } } }, cb as never);
  } else if (t.widget && widgetsAvailable) {
    registerAppTool(server, t.name, { ...config, _meta: { ui: { resourceUri: widgetUri(t.widget) } } }, cb as never);
  } else {
    server.registerTool(t.name, config, cb as never);
  }
}

const hashId = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 12);

export const modeArg = z.enum(["learn", "real"]).describe("learn = demo money on Solana devnet; real = real USDC on mainnet");
