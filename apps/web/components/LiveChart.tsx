"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { web } from "@nana/copy";
import type { AssetData, LiveData } from "@/lib/market-data";

const L = web.live;
const UP = "#4ade80";
const DOWN = "#f87171";
const t = (s: number) => s as UTCTimestamp;

const fmtPrice = (asset: string, v: number) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: asset === "SOL" ? 2 : 0, maximumFractionDigits: asset === "SOL" ? 2 : 0 })}`;

function Chart({ d }: { d: AssetData }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "rgba(244,244,245,0.6)",
        fontFamily: "var(--font-geist), system-ui, sans-serif",
        attributionLogo: true, // TradingView attribution (license requirement)
        panes: { separatorColor: "rgba(255,255,255,0.08)", enableResize: false },
      },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "rgba(255,255,255,0.25)" }, horzLine: { color: "rgba(255,255,255,0.25)" } },
    });

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
      priceFormat: { type: "price", precision: d.asset === "SOL" ? 2 : 0, minMove: d.asset === "SOL" ? 0.01 : 1 },
    });
    candles.setData(d.candles.map((c) => ({ time: t(c.t), open: c.o, high: c.h, low: c.l, close: c.c })));

    const volume = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(d.candles.map((c) => ({ time: t(c.t), value: c.v, color: c.c >= c.o ? "rgba(74,222,128,0.25)" : "rgba(248,113,113,0.25)" })));

    const line = (color: string, data: { time: number; value: number }[], title: string) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title });
      s.setData(data.map((p) => ({ time: t(p.time), value: p.value })));
    };
    line("rgba(255,255,255,0.85)", d.ema20, L.labels.ema20);
    line("rgba(96,165,250,0.9)", d.ema50, L.labels.ema50);

    d.report.supports.slice(0, 2).forEach((p) =>
      candles.createPriceLine({ price: p, color: "rgba(74,222,128,0.55)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: L.labels.floor }),
    );
    d.report.resistances.slice(0, 2).forEach((p) =>
      candles.createPriceLine({ price: p, color: "rgba(248,113,113,0.55)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: L.labels.ceiling }),
    );

    const rsiS = chart.addSeries(LineSeries, { color: "rgba(244,244,245,0.8)", lineWidth: 1, priceLineVisible: false, title: "RSI" }, 1);
    rsiS.setData(d.rsi.map((p) => ({ time: t(p.time), value: p.value })));
    rsiS.createPriceLine({ price: 70, color: "rgba(248,113,113,0.4)", lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false, title: "" });
    rsiS.createPriceLine({ price: 30, color: "rgba(74,222,128,0.4)", lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false, title: "" });
    const panes = chart.panes();
    panes[1]?.setHeight(90);

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [d]);
  return <div ref={ref} className="h-[440px] w-full" role="img" aria-label={`${d.asset} hourly price chart with trend lines and RSI`} />;
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-2xl border border-line bg-panel px-4 py-3">
      <p className="text-xs text-fg-3">{k}</p>
      <p className={`mt-1 font-[family-name:var(--font-display)] text-xl tabular-nums ${tone === "up" ? "text-learn" : tone === "down" ? "text-[#f87171]" : "text-fg"}`}>{v}</p>
    </div>
  );
}

export function LiveSection({ data }: { data: LiveData }) {
  const [i, setI] = useState(0);
  const d = data.assets[i]!;
  const r = d.report;
  const trendTone = r.trend === "up" ? "up" : r.trend === "down" ? "down" : undefined;
  const at = new Date(data.asOf).toUTCString().slice(17, 22) + " UTC";
  return (
    <div>
      <div role="tablist" aria-label={L.tabsLabel} className="glass inline-flex rounded-full p-1">
        {data.assets.map((a, idx) => (
          <button
            key={a.asset}
            role="tab"
            aria-selected={idx === i}
            onClick={() => setI(idx)}
            className={`min-h-11 rounded-full px-5 text-sm font-bold transition-colors ${idx === i ? "bg-white text-black" : "text-fg-2 hover:text-fg"}`}
          >
            {a.asset}
            <span className={`ml-2 font-normal tabular-nums ${idx === i ? "text-black/60" : a.change24h >= 0 ? "text-learn" : "text-[#f87171]"}`}>
              {a.change24h >= 0 ? "+" : ""}
              {(a.change24h * 100).toFixed(1)}%
            </span>
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="rounded-3xl border border-line bg-panel-2/60 p-3 sm:p-4">
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-fg-3">
            <span className="font-[family-name:var(--font-display)] text-base text-fg">{d.asset}/USD · 1h</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-white/85" /> {L.labels.ema20}</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-[#60a5fa]" /> {L.labels.ema50}</span>
            <span className="flex items-center gap-1.5"><i className="h-0 w-4 border-t border-dashed border-learn" /> {L.labels.floor}</span>
            <span className="flex items-center gap-1.5"><i className="h-0 w-4 border-t border-dashed border-[#f87171]" /> {L.labels.ceiling}</span>
          </div>
          <Chart key={d.asset} d={d} />
        </div>

        <aside className="flex flex-col gap-3" aria-label="Nana's chart brain">
          <div className="grid grid-cols-2 gap-3">
            <Stat k={L.labels.price} v={fmtPrice(d.asset, r.price)} />
            <Stat k={L.labels.trend} v={L.trend[r.trend]} tone={trendTone} />
            <Stat k={L.labels.rsi} v={`${Math.round(r.rsi)} · ${L.momentum[r.momentum]}`} />
            <Stat k={L.labels.atr} v={fmtPrice(d.asset, r.atr)} />
            <Stat k={L.labels.vol} v={`${Math.round(r.volAnnual * 100)}%`} />
            <Stat k={L.labels.floor} v={r.supports[0] ? fmtPrice(d.asset, r.supports[0]) : "—"} />
          </div>
          <div className="rounded-2xl border border-line bg-panel p-4">
            <p className="mb-2 flex items-center gap-2 text-xs font-bold text-learn">✦ Nana says</p>
            <ul className="space-y-1.5 text-sm leading-relaxed text-fg-2">
              {r.plain.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-fg-3">{r.disclaimer}</p>
          </div>
        </aside>
      </div>

      <div className="mt-4 rounded-3xl border border-line bg-panel-2/60 p-5">
        <h3 className="text-lg text-fg">{L.tomorrowTitle}</h3>
        <p className="mt-1 text-sm text-fg-2">{L.tomorrowSub}</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {d.tomorrow.map((x) => (
            <li key={x.strike} className="rounded-2xl border border-line bg-panel p-4">
              <p className="text-sm text-fg-2">
                {d.asset} {L.above} <span className="font-[family-name:var(--font-display)] text-fg tabular-nums">{fmtPrice(d.asset, x.strike)}</span>
              </p>
              <div className="mt-3 h-2 rounded-full bg-white/10" aria-hidden>
                <div className="h-2 rounded-full bg-white" style={{ width: `${Math.round(x.chance * 100)}%` }} />
              </div>
              <p className="mt-2 flex justify-between text-xs text-fg-3">
                <span>{L.chartChance}</span>
                <span className="font-[family-name:var(--font-display)] text-base tabular-nums text-fg">{Math.round(x.chance * 100)}%</span>
              </p>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-3 text-xs text-fg-3">
        {L.source(data.source, at)} {L.pythNote}
      </p>
    </div>
  );
}
