/**
 * In-chat interactive chart card (MCP Apps) for analyze_chart.
 * Charting: TradingView Lightweight Charts 5.3 (Apache-2.0, bundled, so no outside scripts or frames are needed;
 * the TradingView attribution logo stays on as its licence asks). Zoom, pan and crosshair work with mouse and touch.
 * Draws candles + volume + EMA 20/50, the brain's floors/ceilings and, for a market, its YES strike line.
 * 1H/4H/1D and the live refresh call the app-only `chart_view` tool; "Bet" / "Explain" hand a message to the chat.
 * Tool data is drawn with textContent only, never parsed as HTML.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type CandlestickData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { web } from "@nana/copy";
import { fit, fitReady } from "./fit.js";

type TF = "1h" | "4h" | "1d";
type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };
type Market = { id: string; question: string; strike: number; closesAt: string; yes: number };
type Chart = {
  asset: "SOL" | "BTC" | "ETH";
  timeframe: TF;
  candles: Bar[];
  ema20: (number | null)[];
  ema50: (number | null)[];
  price: number;
  change24h: number;
  trend: "up" | "down" | "sideways";
  rsi: number;
  supports: number[];
  resistances: number[];
  source: string;
  tradingView: string;
  market?: Market;
};
type Result = { isError?: boolean; structuredContent?: Record<string, unknown>; content?: { type: string; text?: string }[] };

const C = web.chartCard;
const root = document.getElementById("root")!;
const app = new App({ name: "nana-chart-card", version: "1.0.0" }, {}, { autoResize: true });
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n < 10 ? 3 : 2, maximumFractionDigits: n < 10 ? 3 : 2 })}`;
const pct = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(2)}%`;
const hhmm = (iso: string) => `${iso.slice(11, 16)} UTC`;
const dark = () => document.documentElement.dataset.theme !== "light";

let data: Chart | null = null;
let error: string | null = null;
let busy = false;
let chart: IChartApi | null = null;
let candles: ISeriesApi<"Candlestick"> | null = null;
let volume: ISeriesApi<"Histogram"> | null = null;
let ema20: ISeriesApi<"Line"> | null = null;
let ema50: ISeriesApi<"Line"> | null = null;
let lines: IPriceLine[] = [];
let legend: HTMLElement | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(text: string, cls: string, on: () => void) {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = on;
  return b;
}
const open = (url: string) => void app.openLink({ url }).catch(() => window.open(url, "_blank", "noopener"));
/** Hand a request to the chat as if the person typed it; fall back to adding it to the model's context. */
const ask = (text: string) =>
  void app.sendMessage({ role: "user", content: [{ type: "text", text }] }).catch(() => app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => undefined));

function palette() {
  return dark()
    ? { bg: "#0d0d0f", text: "rgba(244,244,245,0.72)", grid: "rgba(255,255,255,0.05)", up: "#4ade80", down: "#fb7185", e20: "#60a5fa", e50: "#f59e0b", floor: "#4ade80", ceil: "#fb7185", strike: "#e4e4e7" }
    : { bg: "#ffffff", text: "rgba(17,17,19,0.72)", grid: "rgba(0,0,0,0.06)", up: "#15803d", down: "#be123c", e20: "#2563eb", e50: "#d97706", floor: "#15803d", ceil: "#be123c", strike: "#111113" };
}

/** Build the chart once; later data only replaces series data and price lines. */
function ensureChart(host: HTMLElement) {
  const p = palette();
  if (chart) {
    chart.applyOptions({ layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.text }, grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } } });
    return;
  }
  chart = createChart(host, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.text, fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif", attributionLogo: true },
    grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
    crosshair: { mode: CrosshairMode.Normal },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
  });
  candles = chart.addSeries(CandlestickSeries, { upColor: p.up, downColor: p.down, wickUpColor: p.up, wickDownColor: p.down, borderVisible: false });
  volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
  chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
  ema20 = chart.addSeries(LineSeries, { color: p.e20, lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
  ema50 = chart.addSeries(LineSeries, { color: p.e50, lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
  chart.subscribeCrosshairMove((param) => {
    if (!legend || !candles) return;
    const raw = param.time ? param.seriesData.get(candles) : undefined;
    const bar = raw && "open" in raw ? (raw as CandlestickData) : undefined;
    if (bar) legend.textContent = fill(C.ohlc, { o: usd(bar.open), h: usd(bar.high), l: usd(bar.low), c: usd(bar.close) });
    else if (data) legend.textContent = latestLegend(data);
  });
}

const latestLegend = (d: Chart) => {
  const b = d.candles[d.candles.length - 1]!;
  return fill(C.ohlc, { o: usd(b.o), h: usd(b.h), l: usd(b.l), c: usd(b.c) });
};

function setData(d: Chart, fitAll: boolean) {
  if (!chart || !candles || !volume || !ema20 || !ema50) return;
  const p = palette();
  const t = (x: number) => x as UTCTimestamp;
  candles.setData(d.candles.map((b) => ({ time: t(b.t), open: b.o, high: b.h, low: b.l, close: b.c })));
  volume.setData(d.candles.map((b) => ({ time: t(b.t), value: b.v, color: b.c >= b.o ? `${p.up}55` : `${p.down}55` })));
  const line = (vals: (number | null)[]) => d.candles.flatMap((b, i) => (vals[i] == null ? [] : [{ time: t(b.t), value: vals[i]! }]));
  ema20.setData(line(d.ema20));
  ema50.setData(line(d.ema50));
  for (const l of lines) candles.removePriceLine(l);
  lines = [
    ...d.supports.map((price) => candles!.createPriceLine({ price, color: p.floor, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: C.legend.floor })),
    ...d.resistances.map((price) => candles!.createPriceLine({ price, color: p.ceil, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: C.legend.ceiling })),
    ...(d.market ? [candles.createPriceLine({ price: d.market.strike, color: p.strike, lineWidth: 2, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: fill(C.legend.strike, { price: usd(d.market.strike) }) })] : []),
  ];
  // Open on the latest bars so candles are readable; pinch or scroll out to see all of them.
  const SHOW = 120;
  if (fitAll) {
    if (d.candles.length > SHOW) chart.timeScale().setVisibleLogicalRange({ from: d.candles.length - SHOW, to: d.candles.length + 2 });
    else chart.timeScale().fitContent();
  }
  if (legend) legend.textContent = latestLegend(d);
}

async function load(tf: TF, fitAll = true) {
  if (!data || busy) return;
  busy = true;
  error = null;
  if (fitAll) render();
  try {
    const r = (await app.callServerTool({ name: "chart_view", arguments: { asset: data.asset, timeframe: tf, ...(data.market ? { market_id: data.market.id } : {}) } })) as Result;
    const next = r.structuredContent?.chart as Chart | undefined;
    if (r.isError || !next) error = typeof r.structuredContent?.message === "string" ? r.structuredContent.message : C.late;
    else data = next;
  } catch {
    error = C.late;
  } finally {
    busy = false;
    render(fitAll);
  }
}

function render(fitAll = true) {
  if (!data) {
    root.replaceChildren(el("p", "muted", error ?? C.loading));
    fit(app);
    return;
  }
  const d = data;
  // Keep the chart element alive between renders so zoom/pan survive a refresh.
  const host = document.getElementById("tv") ?? el("div", "tv");
  host.id = "tv";
  const card = el("div", "card chart");

  const head = el("div", "chart-head");
  const left = el("div");
  left.append(el("p", "small muted", `${d.asset} / USD`), el("p", "price", usd(d.price)));
  const chips = el("div", "chips");
  chips.append(
    el("span", `chip ${d.change24h >= 0 ? "" : "down"}`, fill(C.change, { pct: pct(d.change24h) })),
    el("span", "chip plain", C.trend[d.trend]),
    el("span", "chip plain", fill(C.rsi, { rsi: d.rsi })),
    el("span", "chip plain live", C.live),
  );
  left.append(chips);
  const tfs = el("div", "tfs");
  for (const tf of ["1h", "4h", "1d"] as const) {
    const b = btn(C.tf[tf], `tf ${tf === d.timeframe ? "on" : ""}`, () => void load(tf));
    b.disabled = busy;
    b.setAttribute("aria-pressed", String(tf === d.timeframe));
    tfs.append(b);
  }
  head.append(left, tfs);
  card.append(head);

  if (d.market) {
    const m = el("div", "mkt");
    m.append(
      el("p", "small", fill(C.market, { q: d.market.question })),
      el("p", "small muted", `${fill(C.yesChance, { pct: `${Math.round(d.market.yes * 100)}%` })} · ${fill(C.closes, { time: hhmm(d.market.closesAt) })}`),
    );
    card.append(m);
  }

  legend = el("p", "legend", latestLegend(d));
  const keys = el("div", "keys");
  const key = (cls: string, label: string) => {
    const k = el("span", "key");
    k.append(el("i", cls), document.createTextNode(label));
    return k;
  };
  keys.append(key("k20", C.legend.ema20), key("k50", C.legend.ema50), key("kf", C.legend.floor), key("kc", C.legend.ceiling));
  card.append(legend, host, keys);
  if (error) card.append(el("p", "error", error));

  const actions = el("div", "actions");
  if (d.market) {
    const q = d.market.question;
    actions.append(btn(C.betYes, "pill yes", () => ask(fill(C.ask.yes, { q }))), btn(C.betNo, "pill no", () => ask(fill(C.ask.no, { q }))));
  }
  actions.append(btn(C.explain, "pill", () => ask(fill(C.ask.explain, { asset: d.asset, tf: C.tf[d.timeframe] }))));
  const modes = app.getHostContext()?.availableDisplayModes ?? [];
  if (modes.includes("fullscreen")) actions.append(btn(C.expand, "pill", () => void app.requestDisplayMode({ mode: "fullscreen" }).catch(() => undefined)));
  card.append(actions);
  card.append(btn(C.tradingView, "link", () => open(d.tradingView)));
  card.append(el("p", "note", fill(C.source, { source: d.source })));

  root.replaceChildren(card);
  ensureChart(host);
  setData(d, fitAll);
  fit(app);
}

/** Refresh the latest prices every 30 s while the card is on screen (keeps the person's zoom). */
function startLive() {
  if (timer) return;
  timer = setInterval(() => {
    if (document.visibilityState === "visible" && data) void load(data.timeframe, false);
  }, 30_000);
}

app.ontoolresult = (params) => {
  const r = params as Result;
  const sc = r.structuredContent ?? {};
  if (r.isError) {
    error = typeof sc.message === "string" ? sc.message : C.late;
    render();
    return;
  }
  if (!sc.chart) {
    // get_brain_track_record shares this card: show its plain lines.
    const card = el("div", "card");
    for (const c of r.content ?? []) if (c.type === "text" && c.text) for (const line of c.text.split("\n")) if (line.trim()) card.append(el("p", "muted", line));
    root.replaceChildren(card);
    fit(app);
    return;
  }
  data = sc.chart as Chart;
  render();
  startLive();
};
app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme;
  if (data) render(false);
};

render();
void app.connect().then(() => {
  const t = app.getHostContext()?.theme;
  if (t) document.documentElement.dataset.theme = t;
  fitReady(app);
});
