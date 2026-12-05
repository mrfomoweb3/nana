/** Plain-language lines the brain uses (§6.5, reading age ~10). */
const usd = (x: number) => (x >= 1000 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`);

export const brainLines = {
  trend: (asset: string, tf: string, t: "up" | "down" | "sideways") =>
    t === "up"
      ? `${asset} has been going up on the ${tf} chart.`
      : t === "down"
        ? `${asset} has been going down on the ${tf} chart.`
        : `${asset} is moving sideways. There is no clear direction.`,
  momentum: (m: "oversold" | "overbought") => (m === "overbought" ? "It has run up fast. It may cool off." : "It has dropped fast. It may bounce."),
  normalMove: (atr: number) => `A normal move per bar is about ${usd(atr)}.`,
  floor: (p: number) => `The nearest floor is near ${usd(p)}.`,
  ceiling: (p: number) => `The nearest ceiling is near ${usd(p)}.`,
  marketVsChart: (marketOdds: string, chartOdds: string, v: "looks_cheap" | "fair" | "looks_expensive") =>
    `The market says ${marketOdds}. The chart says ${chartOdds}. So ${v === "looks_cheap" ? "YES looks cheap" : v === "looks_expensive" ? "YES looks expensive" : "the price looks fair"}.`,
  noDirection: "No clear direction. Practice small or skip.",
  perpStop: (stop: number, maxLoss: number) => `Stop at ${usd(stop)}. Most you can lose is about ${usd(maxLoss)}.`,
  teachTrend: "The trend uses two average lines. When price stays above both, it is going up.",
  teachRsi: (r: number) => `RSI is ${Math.round(r)}. Above 70 is running hot. Below 30 is running cold.`,
  teachPrice: "A price of 40¢ means the market thinks there is a 40% chance.",
};
