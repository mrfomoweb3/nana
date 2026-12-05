import { atr, realisedVol, type Candle } from "@nana/brain";
import { web } from "@nana/copy";
import type { BoardMarket } from "@/lib/board";

export const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-center gap-2 text-sm text-fg-2">
    <span aria-hidden>✦</span> {children}
  </p>
);
export const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-fade mt-2 font-[family-name:var(--font-display)] text-[clamp(2.4rem,5vw,3.6rem)] font-light leading-[1.02] tracking-[-0.03em]">{children}</h2>
);

/** Tiny SVG line from real values. */
function Spark({ values, bands }: { values: number[]; bands?: [number, number] }) {
  const v = values.filter(Number.isFinite);
  if (v.length < 2) return null;
  const lo = Math.min(...v, ...(bands ?? []));
  const hi = Math.max(...v, ...(bands ?? []));
  const W = 240;
  const H = 56;
  const y = (x: number) => H - ((x - lo) / (hi - lo || 1)) * (H - 4) - 2;
  const d = v.map((x, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * W).toFixed(1)},${y(x).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 h-14 w-full" aria-hidden preserveAspectRatio="none">
      {bands?.map((b) => <line key={b} x1="0" x2={W} y1={y(b)} y2={y(b)} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 4" />)}
      <path d={d} fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Board({ markets }: { markets: BoardMarket[] | null }) {
  const b = web.board;
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{b.eyebrow}</Eyebrow>
      <H2>{b.title}</H2>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-fg-2">{b.sub}</p>
      {!markets?.length ? (
        <p className="mt-8 text-fg-2">{b.empty}</p>
      ) : (
        <ul className="mt-8 grid gap-3 md:grid-cols-2">
          {markets.map((m) => {
            const pct = Math.round(m.yes * 100);
            return (
              <li key={m.pda} className="rounded-2xl border border-line bg-panel-2/60 p-4">
                <div className="flex items-start justify-between gap-4">
                  <p className="text-fg">{m.name}</p>
                  <a
                    href={`https://solscan.io/account/${m.pda}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-xs text-fg-2 hover:text-fg"
                  >
                    Solscan ↗
                  </a>
                </div>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
                  <div className="rounded-full bg-white" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-xs text-fg-3">
                  <span>
                    {b.yes} <span className="font-[family-name:var(--font-display)] text-sm tabular-nums text-fg">{pct}%</span>
                  </span>
                  <span>
                    {b.ends} {new Date(m.endTs * 1000).toUTCString().slice(5, 22)} UTC
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-fg-3">{b.note}</p>
    </section>
  );
}

export function BrainDeep({ candles, rsiValues }: { candles: Candle[] | null; rsiValues: number[] | null }) {
  const b = web.brainDeep;
  const closes = candles?.map((c) => c.c) ?? [];
  const atrVals = candles ? atr(candles).slice(-120) : [];
  const volVals = candles ? closes.slice(-120).map((_, i, arr) => realisedVol(closes.slice(0, closes.length - arr.length + i + 1), 8760)) : [];
  const sparks: (React.ReactNode | null)[] = candles
    ? [
        <Spark key="t" values={closes.slice(-120)} />,
        <Spark key="r" values={(rsiValues ?? []).slice(-120)} bands={[30, 70]} />,
        <Spark key="a" values={atrVals} />,
        <Spark key="v" values={volVals} />,
        <Spark key="s" values={closes.slice(-120)} />,
      ]
    : [];
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{b.eyebrow}</Eyebrow>
      <H2>{b.title}</H2>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-fg-2">{b.sub}</p>
      <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {b.items.map((it, i) => (
          <li key={it.k} className="flex flex-col rounded-3xl border border-line bg-panel-2/60 p-5">
            <span className="font-[family-name:var(--font-display)] text-xs tabular-nums text-fg-3">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="mt-2 text-lg text-fg">{it.k}</h3>
            <p className="mt-2 text-sm leading-relaxed text-fg-2">{it.how}</p>
            <p className="mt-2 text-sm leading-relaxed text-fg">{it.says}</p>
            <div className="mt-auto">{sparks[i]}</div>
          </li>
        ))}
      </ol>
      <p className="mt-5 max-w-3xl text-sm leading-relaxed text-fg-2">{b.record}</p>
    </section>
  );
}

export function Compare() {
  const c = web.compare;
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{c.eyebrow}</Eyebrow>
      <H2>{c.title}</H2>
      <div className="mt-8 overflow-x-auto rounded-3xl border border-line">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-white/[0.03]">
              {c.cols.map((h, i) => (
                <th key={h || "k"} scope="col" className={`px-4 py-3 font-bold ${i === 1 ? "text-fg" : "text-fg-2"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c.rows.map((row) => (
              <tr key={row[0]} className="border-b border-line last:border-0">
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="px-4 py-3 font-normal text-fg-2">
                      {cell}
                    </th>
                  ) : (
                    <td key={i} className={`px-4 py-3 ${i === 1 ? "bg-white/[0.04] text-fg" : "text-fg-2"}`}>
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-fg-2">{c.foot}</p>
    </section>
  );
}

export function SafetyDeep() {
  const s = web.safetyDeep;
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{s.eyebrow}</Eyebrow>
      <H2>{s.title}</H2>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {s.items.map((it) => (
          <li key={it.t} className="rounded-3xl border border-line bg-panel-2/60 p-5">
            <span className="grid size-9 place-items-center rounded-full border border-line-strong text-fg" aria-hidden>
              ✓
            </span>
            <h3 className="mt-4 text-lg text-fg">{it.t}</h3>
            <p className="mt-1.5 leading-relaxed text-fg-2">{it.d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Faq() {
  const f = web.faq;
  return (
    <section className="card px-6 py-12 sm:px-10">
      <H2>{f.title}</H2>
      <div className="mt-8 divide-y divide-line rounded-3xl border border-line">
        {f.items.map((it) => (
          <details key={it.q} className="group px-5 py-4">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-lg text-fg">
              {it.q}
              <span className="text-fg-3 transition-transform group-open:rotate-45" aria-hidden>
                +
              </span>
            </summary>
            <p className="mt-2 max-w-3xl leading-relaxed text-fg-2">{it.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function Stack() {
  return (
    <section aria-label={web.stack.title} className="card flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-6 sm:px-10">
      <span className="text-sm text-fg-3">{web.stack.title}</span>
      {web.stack.items.map((x) => (
        <span key={x} className="font-[family-name:var(--font-display)] text-lg text-fg-2">
          {x}
        </span>
      ))}
    </section>
  );
}
