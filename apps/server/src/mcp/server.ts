/** Builds one McpServer per request, scoped to the signed-in user (§8). */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { RESOURCE_MIME_TYPE, registerAppResource } from "@modelcontextprotocol/ext-apps/server";
import { SERVER_INSTRUCTIONS } from "@nana/copy";
import { visibleTools, type ToolName } from "@nana/core";
import type { Deps } from "../deps.js";
import type { Session } from "../session.js";
import { register, widgetUri, type ToolDef, type WidgetName } from "./define.js";
import { analyzeChartTool, brainRecordTool, chartViewTool } from "./tools/chart.js";
import { getLeaderboardTool } from "./tools/leaderboard.js";
import { getMarketTool, listMarketsTool } from "./tools/markets.js";
import { mySyncCodeTool, myProfileTool, setNicknameTool } from "./tools/profile.js";
import { startTool } from "./tools/start.js";
import { claimWinningsTool, createTradeLinkTool, explainMarketTool, getPositionsTool, learnMoneyTool, perpCheckTool, quoteBetTool, tradeLinkConfirmTool, tradeLinkQuoteTool } from "./tools/trade.js";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TOOLS: ToolDef<any>[] = [
  startTool,
  myProfileTool,
  setNicknameTool,
  mySyncCodeTool,
  listMarketsTool,
  getMarketTool,
  explainMarketTool,
  quoteBetTool,
  createTradeLinkTool,
  tradeLinkQuoteTool,
  tradeLinkConfirmTool,
  getPositionsTool,
  claimWinningsTool,
  learnMoneyTool,
  getLeaderboardTool,
  perpCheckTool,
  analyzeChartTool,
  chartViewTool,
  brainRecordTool,
];

const WIDGETS: WidgetName[] = ["market-card", "chart-card", "quote-card", "portfolio-card", "lesson-card", "leaderboard-card", "receipt-card", "profile-card"];
const widgetDir = fileURLToPath(new URL("../../../widgets/dist/", import.meta.url));
const widgetFile = (w: WidgetName) => `${widgetDir}${w}.html`;

export function buildServer(d: Deps, s: Session): McpServer {
  // title/icons/websiteUrl = MCP Implementation metadata (SDK 2.4.0 ImplementationSchema): what apps show as the name.
  const site = d.env.WEB_URL.replace(/\/$/, "");
  const server = new McpServer(
    {
      name: "nana",
      title: "Nana",
      version: pkg.version,
      description: "Learn and trade Solana prediction markets by chatting.",
      websiteUrl: site,
      icons: [{ src: `${site}/nana-icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] }],
    },
    { instructions: SERVER_INSTRUCTIONS },
  );
  const allowed = new Set<ToolName>(visibleTools(s.type, d.env));
  const available = new Set(WIDGETS.filter((w) => existsSync(widgetFile(w))));

  for (const w of available) {
    registerAppResource(server, w, widgetUri(w), { mimeType: RESOURCE_MIME_TYPE, description: `Nana ${w}` }, async () => ({
      contents: [
        {
          uri: widgetUri(w),
          mimeType: RESOURCE_MIME_TYPE,
          text: readFileSync(widgetFile(w), "utf8"),
          _meta: { ui: { csp: { connectDomains: [d.env.APP_URL], resourceDomains: [] } } },
        },
      ],
    }));
  }

  for (const t of TOOLS) {
    if (!allowed.has(t.name)) continue; // §8: child sessions never even see real-money tools
    register(server, t, { d, s }, t.appOnly ? available.has("quote-card") : t.widget ? available.has(t.widget) : false);
  }
  return server;
}

export const registeredToolNames = () => TOOLS.map((t) => t.name);
