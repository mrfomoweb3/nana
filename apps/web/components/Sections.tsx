import Link from "next/link";
import { web } from "@nana/copy";
import type { LeaderRow } from "@/lib/markets-api";
import { Head } from "./Heads";
import { NanaMark } from "./Logo";

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-center gap-2 text-sm text-fg-2">
    <span aria-hidden>✦</span> {children}
  </p>
);
const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-fade mt-2 font-[family-name:var(--font-display)] text-[clamp(2.4rem,5vw,3.6rem)] font-light leading-[1.02] tracking-[-0.03em]">{children}</h2>
);
const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-fg-2">
    <span aria-hidden>✺</span> {children}
  </span>
);

export type Stats = { open: number | null; settled: number | null; players: number | null; bets: number | null };

export function StatsStrip({ s }: { s: Stats }) {
  const fmt = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US"));
  const items: [string, string][] = [
    [web.stats.open, fmt(s.open)],
    [web.stats.settled, fmt(s.settled)],
    [web.stats.players, fmt(s.players)],
    [web.stats.bets, fmt(s.bets)],
  ];
  return (
    <section aria-label="Live numbers" className="card grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
      {items.map(([label, value]) => (
        <div key={label} className="px-6 py-6">
          <p className="font-[family-name:var(--font-display)] text-3xl font-light tabular-nums tracking-tight">{value}</p>
          <p className="mt-1 text-sm text-fg-3">{label}</p>
        </div>
      ))}
    </section>
  );
}

/** Tilted chat mock, like the reference's 3D product screen. Shows a real Nana flow. */
function ChatMock() {
  return (
    <div className="relative mx-auto w-full max-w-[440px] lg:tilt" aria-hidden>
      <div className="card overflow-hidden p-4 shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-2 border-b border-line pb-3 text-xs text-fg-3">
          <NanaMark size={16} /> Nana in your chat
        </div>
        <div className="space-y-3 pt-4 text-sm">
          <div className="flex items-end justify-end gap-2">
            <p className="w-fit max-w-[80%] rounded-2xl rounded-br-md bg-white/10 px-3 py-2">What hourly markets are open?</p>
            <Head n={28} size={28} />
          </div>
          <div className="rounded-2xl border border-line bg-panel-2 p-3">
            <p className="mb-2 text-[11px] font-bold text-learn">🧪 Learn mode — demo money</p>
            <p className="text-fg">SOL above $60.00 at 16:00 UTC</p>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-white/10">
              <div className="w-[40%] rounded-full bg-white" />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-fg-2">
              <span>YES 40%</span>
              <span>NO 60%</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-fg-2">Market says 40%. Chart says 31%. YES looks pricey. The chart can't see news. Not financial advice.</p>
          </div>
          <div className="flex items-end justify-end gap-2">
            <p className="w-fit max-w-[80%] rounded-2xl rounded-br-md bg-white/10 px-3 py-2">Put 5 demo dollars on NO.</p>
            <Head n={28} size={28} />
          </div>
          <p className="w-fit rounded-2xl rounded-bl-md border border-line px-3 py-2 text-fg-2">Here is your link. Check the numbers, then tap Confirm bet. Most you can lose: 5 demo dollars.</p>
        </div>
      </div>
    </div>
  );
}

export function HowItWorks() {
  return (
    <section className="card relative overflow-hidden px-6 py-12 sm:px-10">
      <div className="absolute right-6 top-6 hidden sm:block">
        <Pill>Step by step</Pill>
      </div>
      <div className="grid items-center gap-12 lg:grid-cols-[1fr_1fr]">
        <div>
          <Eyebrow>{web.how.eyebrow}</Eyebrow>
          <H2>{web.how.title}</H2>
          <ol className="mt-8 space-y-6">
            {web.how.steps.map((s, i) => (
              <li key={s.t} className="flex gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong text-xs tabular-nums text-fg-2">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="text-lg text-fg">{s.t}</h3>
                  <p className="mt-1 max-w-md leading-relaxed text-fg-2">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <ChatMock />
      </div>
    </section>
  );
}

function QuoteMock() {
  return (
    <div className="mt-5 rounded-2xl border border-line bg-panel-2 p-4" aria-label="Example quote">
      <p className="mb-3 text-[11px] font-bold text-learn">{web.quote.badge}</p>
      <p className="text-sm text-fg">{web.quote.title}</p>
      <dl className="mt-3 divide-y divide-line text-sm">
        {web.quote.rows.map(([k, v]) => (
          <div key={k} className={`flex justify-between py-1.5 ${k === "Most you can lose" ? "font-bold text-fg" : "text-fg-2"}`}>
            <dt>{k}</dt>
            <dd className="tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-fg-3">{web.quote.note}</span>
        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black">{web.quote.approve}</span>
      </div>
    </div>
  );
}

function Bars() {
  // illustrative calibration bars for the track-record card
  const h = [38, 52, 30, 80, 46, 64, 28, 58, 72];
  return (
    <div className="mt-5 flex h-28 items-end gap-2" aria-hidden>
      {h.map((v, i) => (
        <div key={i} className={`flex-1 rounded-t-md ${i === 3 ? "bg-white" : "bg-white/15"}`} style={{ height: `${v}%` }} />
      ))}
    </div>
  );
}

export function Features({ leaders }: { leaders: LeaderRow[] | null }) {
  const f = web.features;
  const Card = ({ title, body, children, className = "" }: { title: string; body: string; children?: React.ReactNode; className?: string }) => (
    <article className={`rounded-3xl border border-line bg-panel-2/60 p-6 ${className}`}>
      <h3 className="text-xl text-fg">{title}</h3>
      <p className="mt-2 max-w-prose leading-relaxed text-fg-2">{body}</p>
      {children}
    </article>
  );
  return (
    <section className="card px-6 py-12 sm:px-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Eyebrow>{f.eyebrow}</Eyebrow>
          <H2>{f.title}</H2>
        </div>
        <div className="hidden sm:block">
          <Pill>What it can do</Pill>
        </div>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-6">
        <Card title={f.predictions.t} body={f.predictions.d} className="md:col-span-3">
          <QuoteMock />
        </Card>
        <Card title={f.perps.t} body={f.perps.d} className="md:col-span-3">
          <div className="mt-5 grid grid-cols-3 gap-2 text-center" aria-label="Example perp">
            {[
              ["Up", "SOL"],
              ["2x", "Leverage"],
              ["−50%", "Wiped out if SOL falls"],
            ].map(([a, b]) => (
              <div key={b} className="rounded-2xl border border-line bg-panel p-3">
                <p className="font-[family-name:var(--font-display)] text-2xl font-light tabular-nums">{a}</p>
                <p className="mt-1 text-xs text-fg-3">{b}</p>
              </div>
            ))}
          </div>
        </Card>
        <Card title={f.learn.t} body={f.learn.d} className="md:col-span-2">
          <div className="mt-5" aria-label="Lesson progress example">
            <div className="flex justify-between text-xs text-fg-3">
              <span>Lessons</span>
              <span>4 of 12</span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-white/10">
              <div className="h-2 w-1/3 rounded-full bg-learn" />
            </div>
          </div>
        </Card>
        <Card title={f.brain.t} body={f.brain.d} className="md:col-span-2">
          <Bars />
        </Card>
        <Card title={f.safety.t} body={f.safety.d} className="md:col-span-2" />
        <Card title={f.family.t} body={f.family.d} className="md:col-span-6">
          {leaders?.length ? (
            <ol className="mt-5 grid gap-2 sm:grid-cols-3" aria-label={f.family.t}>
              {leaders.slice(0, 3).map((r, i) => (
                <li key={r.rank} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-panel px-4 py-3">
                  <span className="text-fg-3">{r.rank}</span>
                  <span className="flex min-w-0 items-center gap-2.5 text-fg">
                    <Head n={[7, 20, 30][i] ?? 7} size={34} />
                    <span className="truncate">{r.name}</span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${r.pnlText.startsWith("-") ? "text-rose-200" : "text-learn"}`}>{r.pnlText.replace(" demo dollars", "").replace(" demo dollar", "")}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-5 text-fg-2">{f.family.empty}</p>
          )}
          <Link href="/leaderboard" className="mt-4 inline-block font-bold text-fg underline underline-offset-4">
            {f.family.more} →
          </Link>
        </Card>
      </div>
    </section>
  );
}

export function PmAmm() {
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{web.pmamm.eyebrow}</Eyebrow>
      <H2>{web.pmamm.title}</H2>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-fg-2">{web.pmamm.d}</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-3">
        {web.honest.map((h) => (
          <li key={h} className="rounded-2xl border border-line p-4 text-sm leading-relaxed text-fg-2">
            {h}
          </li>
        ))}
      </ul>
    </section>
  );
}

const GROUP_HEADS = [
  [20, 18, 35],
  [7, 28, 15],
  [30, 23, 9],
  [42, 13, 2],
];

export function Everyone() {
  const e = web.everyone;
  return (
    <section className="card px-6 py-12 sm:px-10">
      <Eyebrow>{e.eyebrow}</Eyebrow>
      <H2>{e.title}</H2>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {e.items.map((it, i) => (
          <li key={it.who} className="rounded-3xl border border-line bg-panel-2/60 p-6">
            <span className="flex -space-x-3" aria-hidden>
              {GROUP_HEADS[i]!.map((n) => (
                <Head key={n} n={n} size={52} className="ring-2 ring-panel" />
              ))}
            </span>
            <h3 className="mt-5 text-lg text-fg">{it.who}</h3>
            <p className="mt-1.5 leading-relaxed text-fg-2">{it.d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
