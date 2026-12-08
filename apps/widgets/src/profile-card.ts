/**
 * In-chat profile card (MCP Apps) for my_profile / set_nickname: who you are to Nana, your practice wallet, money,
 * record and rank, a one-tap dashboard link, and a sync code to use the same profile in another chat.
 * Drawn with textContent only: tool data is never parsed as HTML.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import { fit, fitReady } from "./fit.js";
import { banner, web } from "@nana/copy";

type Stats = { bets: number; wins: number; pnlText: string; rank: number | null; players: number };
type Profile = {
  nickname: string;
  type: keyof typeof web.profile.badges;
  synced: "email" | "code";
  human?: boolean;
  email: string | null;
  memberSince: string;
  wallet: { address: string; explorer: string };
  balanceText: string;
  inPositionsText: string;
  openBets: number;
  stats: Stats;
};
type Result = { isError?: boolean; structuredContent?: Record<string, unknown> };

const P = web.profile;
const root = document.getElementById("root")!;
const app = new App({ name: "nana-profile-card", version: "1.0.0" }, {}, { autoResize: true });
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

let profile: Profile | null = null;
let dashboard: string | null = null;
let code: { code: string; until: string } | null = null;
let busy = false;
let error: string | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
const open = (url: string) => void app.openLink({ url }).catch(() => window.open(url, "_blank", "noopener"));
const initials = (n: string) => [...n.trim()].slice(0, 2).join("").toUpperCase() || "N";

function stat(k: string, v: string, tone = "") {
  const box = el("div", "stat");
  box.append(el("p", "k", k), el("p", `v ${tone}`, v));
  return box;
}

/** Redraw, then report the new height (every branch, including early returns). */
function render() {
  draw();
  fit(app);
}

function draw() {
  root.replaceChildren();
  if (!profile) {
    root.append(el("p", "muted", error ?? web.dashboard.loading));
    return;
  }
  const p = profile;
  const card = el("div", "card");

  const head = el("div", "who");
  head.append(el("div", "avatar", initials(p.nickname)));
  const name = el("div");
  name.append(el("p", "small muted", P.eyebrow), el("h1", "name", p.nickname));
  const chips = el("div", "chips");
  chips.append(el("span", "chip", banner("learn")), el("span", "chip plain", P.badges[p.type] ?? p.type));
  if (p.human) chips.append(el("span", "chip", P.human.badge));
  name.append(chips);
  head.append(name);
  card.append(head);

  const w = el("div", "wallet");
  w.append(el("p", "small muted", P.wallet));
  const addr = el("code", "addr", p.wallet.address);
  const row = el("div", "addr-row");
  const copy = el("button", "link", P.copy);
  copy.type = "button";
  copy.onclick = () =>
    void navigator.clipboard
      ?.writeText(p.wallet.address)
      .then(() => (copy.textContent = P.copied))
      .catch(() => undefined);
  const scan = el("button", "link", "Solscan ↗");
  scan.type = "button";
  scan.onclick = () => open(p.wallet.explorer);
  row.append(addr, copy, scan);
  w.append(row);
  card.append(w);

  const grid = el("div", "stats");
  grid.append(
    stat(P.stats.balance, p.balanceText),
    stat(P.stats.inBets, p.inPositionsText),
    stat(P.stats.record, fill(P.record, { wins: p.stats.wins, bets: p.stats.bets })),
    stat(P.stats.pnl, p.stats.pnlText, p.stats.pnlText.startsWith("+") ? "up" : p.stats.pnlText.startsWith("-") ? "down" : ""),
    stat(P.stats.rank, p.stats.rank ? fill(P.rankOf, { rank: p.stats.rank, players: p.stats.players }) : P.noRank),
  );
  card.append(grid);

  if (dashboard) {
    const b = el("button", "confirm", `${P.dashboard} ↗`);
    b.type = "button";
    b.onclick = () => open(dashboard!);
    card.append(b);
  }

  const sync = el("div", "sync");
  sync.append(el("h2", "h2", P.syncTitle), el("p", "small muted", P.syncSub));
  if (p.synced === "email" && p.email) sync.append(el("p", "small", fill(P.syncedEmail, { email: p.email })));
  if (code) {
    sync.append(el("p", "small muted", P.code), el("p", "code", code.code), el("p", "small muted", fill(P.codeUntil, { time: code.until })));
    const ol = el("ol", "steps");
    for (const s of P.steps) ol.append(el("li", "", s));
    sync.append(ol);
  } else {
    if (p.synced !== "email") sync.append(el("p", "small muted", P.syncedCode));
    const g = el("button", "ghost", busy ? P.gettingCode : P.getCode);
    g.type = "button";
    g.disabled = busy;
    g.onclick = () => void getCode();
    sync.append(g);
  }
  card.append(sync);
  if (error) card.append(el("p", "error", error));
  card.append(el("p", "small muted", fill(P.since, { date: p.memberSince.slice(0, 10) })));
  root.append(card);
}

async function getCode() {
  busy = true;
  error = null;
  render();
  try {
    const r = (await app.callServerTool({ name: "get_sync_code", arguments: {} })) as Result;
    const sc = r.structuredContent ?? {};
    if (r.isError || typeof sc.code !== "string") error = typeof sc.message === "string" ? sc.message : web.dashboard.offline;
    else code = { code: sc.code, until: `${String(sc.expiresAt).slice(11, 16)} UTC` };
  } catch {
    error = web.dashboard.offline;
  } finally {
    busy = false;
    render();
  }
}

app.ontoolresult = (params) => {
  const r = params as Result;
  const sc = r.structuredContent ?? {};
  if (r.isError) {
    error = typeof sc.message === "string" ? sc.message : web.dashboard.offline;
    render();
    return;
  }
  if (!sc.profile) return;
  profile = sc.profile as Profile;
  dashboard = (sc.dashboard as { url?: string } | undefined)?.url ?? null;
  render();
};
app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme;
};

render();
void app.connect().then(() => {
  const t = app.getHostContext()?.theme;
  if (t) document.documentElement.dataset.theme = t;
  fitReady(app);
});
