/**
 * In-chat bet card (MCP Apps) for create_trade_link: the same check-then-confirm as /t/:id, inside Claude or
 * ChatGPT. Re-quotes when it opens (trade_link_quote) and again on confirm (trade_link_confirm). Both tools are
 * app-only (visibility ["app"]): the model can't call them, so only the person's tap places the bet.
 * Everything is drawn with textContent: tool data is never parsed as HTML.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import { fit, fitReady } from "./fit.js";
import { banner, web } from "@nana/copy";

type Row = { label: string; value: string; strong?: boolean };
type Quote = { sharesOut: string; rows: Row[]; moved?: boolean };
type Result = { isError?: boolean; structuredContent?: Record<string, unknown>; content?: unknown };
type LinkData = {
  link: { url: string; intentId: string; expiresAt: string };
  bet: { question: string; side: "yes" | "no"; closesAt: string; yesMeans?: string; noMeans?: string };
  rows: Row[];
};

const a = web.approve;
const root = document.getElementById("root")!;
const app = new App({ name: "nana-bet-card", version: "1.0.0" }, {}, { autoResize: true });

let data: LinkData | null = null;
let rows: Row[] = [];
let seen: string | null = null;
let moved = false;
let busy = false;
let error: string | null = null;
let done: { explorer: string; sharesText: string } | null = null;
let failed = false;
let timer: ReturnType<typeof setInterval> | undefined;
let countdown: HTMLElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const hhmm = (iso: string) => `${iso.slice(11, 16)} UTC`;
const msgOf = (r: Result) => (typeof r.structuredContent?.message === "string" ? r.structuredContent.message : a.states.offline.d);
const left = (iso: string) => {
  const s = Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function link(label: string, url: string) {
  const b = el("button", "link", label);
  b.type = "button";
  b.onclick = () => void app.openLink({ url }).catch(() => window.open(url, "_blank", "noopener"));
  return b;
}

/** Redraw, then report the new height (every branch, including early returns). */
function render() {
  draw();
  fit(app);
}

function draw() {
  root.replaceChildren();
  countdown = null;
  if (!data) {
    root.append(el("p", "muted", error ?? a.card.loading));
    return;
  }
  const card = el("div", "card");
  const head = el("div", "chips");
  head.append(el("span", "chip", banner("learn")), el("span", "muted small", a.network.devnet));
  card.append(head);
  card.append(el("h1", data.bet.side === "yes" ? "title yes" : "title no", a.card.side[data.bet.side]));
  card.append(el("p", "question", data.bet.question));

  if (done) {
    card.append(el("h2", "state ok", `✓ ${a.learn.done.t}`));
    card.append(el("p", "muted", a.learn.done.d.replace("{time}", hhmm(data.bet.closesAt))));
    card.append(el("p", "small", done.sharesText));
    card.append(link(`${a.viewTx} ↗`, done.explorer));
    root.append(card);
    return;
  }
  if (failed) {
    card.append(el("h2", "state warn", a.learn.failed.t));
    card.append(el("p", "muted", error ?? a.learn.failed.d));
    root.append(card);
    return;
  }

  card.append(el("p", moved ? "note moved" : "note", moved ? a.learn.moved : rows.length ? a.learn.fresh : a.learn.checking));
  const dl = el("dl", "rows");
  for (const r of rows) {
    const line = el("div", "row");
    line.append(el("dt", "", r.label), el("dd", r.strong ? "strong" : "", r.value));
    dl.append(line);
  }
  card.append(dl);
  if (data.bet.yesMeans && data.bet.noMeans) {
    const means = el("div", "means");
    const y = el("p");
    y.append(el("b", "yes", `${a.yesMeans} `), document.createTextNode(`${data.bet.yesMeans}.`));
    const n = el("p");
    n.append(el("b", "no", `${a.noMeans} `), document.createTextNode(`${data.bet.noMeans}.`));
    means.append(y, n);
    card.append(means);
  }

  const btn = el("button", "confirm", busy && rows.length ? a.learn.confirming : a.learn.confirm);
  btn.type = "button";
  btn.disabled = busy || !rows.length;
  btn.onclick = () => void confirm();
  card.append(btn);
  countdown = el("p", "muted small", a.expiresIn.replace("{time}", left(data.link.expiresAt)));
  card.append(countdown);
  if (error) card.append(el("p", "error", error));
  const trust = el("ul", "trust");
  for (const t of a.learn.trust) trust.append(el("li", "", `✓ ${t}`));
  card.append(trust);
  card.append(link(a.card.openWeb, data.link.url));
  root.append(card);
}

async function requote() {
  if (!data) return;
  busy = true;
  render();
  try {
    const r = (await app.callServerTool({ name: "trade_link_quote", arguments: { intent_id: data.link.intentId } })) as Result;
    if (r.isError) {
      error = msgOf(r);
      const code = r.structuredContent?.errorCode;
      if (code === "INTENT_USED" || code === "INTENT_EXPIRED" || code === "MARKET_EXPIRED" || code === "NOT_FOUND") failed = true;
    } else {
      const q = r.structuredContent?.quote as Quote | undefined;
      if (q) {
        rows = q.rows;
        seen = q.sharesOut;
        moved = Boolean(q.moved);
      }
    }
  } catch {
    // Host can't proxy app calls: show the chat's own numbers; the web link still works.
    error = a.card.closed;
  } finally {
    busy = false;
    render();
  }
}

async function confirm() {
  if (!data || busy) return;
  busy = true;
  error = null;
  render();
  try {
    const args: Record<string, string> = { intent_id: data.link.intentId };
    if (seen) args.seen_shares = seen;
    const r = (await app.callServerTool({ name: "trade_link_confirm", arguments: args })) as Result;
    const sc = r.structuredContent ?? {};
    if (r.isError) {
      error = msgOf(r);
      if (sc.errorCode === "INTENT_USED" || sc.errorCode === "INTENT_EXPIRED" || sc.errorCode === "MARKET_EXPIRED") failed = true;
    } else if (sc.moved) {
      const q = sc.quote as Quote;
      rows = q.rows;
      seen = q.sharesOut;
      moved = true;
    } else if (sc.done) {
      done = { explorer: String(sc.explorer), sharesText: String(sc.sharesText) };
      if (timer) clearInterval(timer);
      void app
        .updateModelContext({ content: [{ type: "text", text: `The person confirmed the bet on the card: ${a.card.side[data.bet.side]}, ${data.bet.question} (${done.sharesText}). Transaction: ${done.explorer}` }] })
        .catch(() => undefined);
    }
  } catch {
    error = a.card.closed;
  } finally {
    busy = false;
    render();
  }
}

app.ontoolresult = (p) => {
  const r = p as Result;
  if (r.isError) {
    error = msgOf(r);
    render();
    return;
  }
  const sc = r.structuredContent as Partial<LinkData> | undefined;
  if (!sc?.link || !sc.bet) return;
  data = { link: sc.link, bet: sc.bet, rows: sc.rows ?? [] };
  rows = data.rows;
  render();
  // Only the countdown text changes each second: re-drawing the card could swallow a tap on Confirm.
  timer ??= setInterval(() => {
    if (data && countdown?.isConnected) countdown.textContent = a.expiresIn.replace("{time}", left(data.link.expiresAt));
  }, 1000);
  void requote();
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
