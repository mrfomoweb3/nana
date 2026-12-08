"use client";
/** Odds over time on /m/:id (READY.md §2.2): the pool's YES chance, sampled every 5 minutes by the keeper. */
import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, type UTCTimestamp } from "lightweight-charts";
import { web } from "@nana/copy";
import type { OddsPoint } from "@/lib/markets-api";

const C = web.market.chart;

export function OddsChart({ points }: { points: OddsPoint[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !points.length) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "rgba(244,244,245,0.6)",
        fontFamily: "var(--font-geist), system-ui, sans-serif",
        attributionLogo: true, // TradingView attribution (license requirement)
      },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)", scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "rgba(255,255,255,0.25)" }, horzLine: { color: "rgba(255,255,255,0.25)" } },
      handleScroll: false,
      handleScale: false,
    });
    const s = chart.addSeries(AreaSeries, {
      lineColor: "#4ade80",
      topColor: "rgba(74,222,128,0.28)",
      bottomColor: "rgba(74,222,128,0.02)",
      lineWidth: 2,
      title: C.yes,
      priceFormat: { type: "custom", minMove: 0.1, formatter: (v: number) => `${v.toFixed(0)}%` },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    });
    s.setData(points.map((p) => ({ time: p.t as UTCTimestamp, value: p.yes * 100 })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points]);

  if (!points.length) return <p className="mt-4 text-fg-2">{C.empty}</p>;
  return <div ref={ref} className="mt-5 h-[260px] w-full" role="img" aria-label={C.label} />;
}
