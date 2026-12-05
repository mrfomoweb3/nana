import Link from "next/link";
import { web } from "@nana/copy";
import { HeadStack } from "./Heads";
import { ChatGPTLogo, ClaudeLogo } from "./BrandLogos";
import { NanaMark } from "./Logo";
import { SiteNav } from "./Site";

function Orb() {
  return (
    <div className="relative mx-auto aspect-square w-[min(68vw,300px)]">
      <div className="orb absolute inset-0" />
      <div className="orb-rim absolute -inset-[2px]" />
      <div className="absolute inset-0 grid place-items-center">
        <div className="flex items-center gap-3 text-white">
          <NanaMark size={46} />
          <span className="font-[family-name:var(--font-display)] text-5xl font-light tracking-tight">nana</span>
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section className="card relative isolate overflow-hidden px-5 pb-14 pt-6 sm:px-10">
      <div className="stars pointer-events-none absolute inset-0 -z-10 opacity-70" />
      <div className="horizon pointer-events-none absolute left-1/2 top-[52%] -z-10 h-[900px] w-[1600px] -translate-x-1/2" />
      <div className="fog pointer-events-none absolute left-1/2 top-[44%] -z-10 h-56 w-[70%] -translate-x-1/2" />

      <SiteNav />

      <div className="mt-14 sm:mt-16">
        <Orb />
      </div>

      <div className="relative mx-auto mt-8 max-w-3xl text-center">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[0.03] px-3 py-1 text-xs text-fg-2">
          <span className="size-1.5 rounded-full bg-learn" aria-hidden /> {web.hero.badge} · {web.hero.eyebrow}
        </p>
        <h1 className="text-fade font-[family-name:var(--font-display)] text-[clamp(3rem,9vw,6.5rem)] font-light leading-[0.95] tracking-[-0.04em]">
          {web.hero.title}
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-pretty text-lg leading-relaxed text-fg-2">{web.hero.sub}</p>
      </div>

      <div className="glass relative mx-auto mt-9 max-w-2xl rounded-3xl p-4 text-left">
        <p className="min-h-12 px-1 text-fg-3">{web.hero.inputPlaceholder}</p>
        <div className="flex items-center justify-between">
          <span className="grid size-9 place-items-center rounded-full border border-line-strong text-fg-2" aria-hidden>
            +
          </span>
          <Link href="/connect" aria-label="Add Nana to your chat" className="grid size-11 place-items-center rounded-full bg-white text-black">
            ↑
          </Link>
        </div>
      </div>

      <ul className="relative mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2" aria-label="Things you can ask">
        {web.hero.chips.map((c, i) => (
          <li key={c}>
            <Link
              href="/connect"
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors ${
                i === 0 ? "border-white/40 bg-white/90 text-black hover:bg-white" : "border-line-strong bg-white/[0.04] text-fg-2 hover:text-fg"
              }`}
            >
              {c}
            </Link>
          </li>
        ))}
      </ul>

      <div className="relative mt-8 flex items-center justify-center gap-3 text-sm text-fg-2">
        <HeadStack ids={[28, 20, 30, 18, 24, 42]} />
        <span>{web.hero.people}</span>
      </div>

      <div className="relative mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/connect#claude" className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-white pl-4 pr-6 font-bold text-black">
          <ClaudeLogo size={20} /> {web.hero.ctaClaude} <span aria-hidden>→</span>
        </Link>
        <Link href="/connect#chatgpt" className="glass inline-flex min-h-12 items-center gap-2.5 rounded-full pl-4 pr-6 font-bold text-fg">
          <ChatGPTLogo size={20} /> {web.hero.ctaChatGPT}
        </Link>
      </div>
    </section>
  );
}
