import Link from "next/link";
import { web } from "@nana/copy";
import { Wordmark } from "./Logo";

/** Glass nav pill shared by every page. */
export function SiteNav() {
  return (
    <nav aria-label="Main" className="glass relative z-20 mx-auto flex w-fit items-center gap-1 rounded-full p-1.5 pl-4">
      <Link href="/" aria-label="Nana home" className="rounded-full">
        <Wordmark />
      </Link>
      <div className="mx-3 hidden h-5 w-px bg-white/10 sm:block" />
      {[
        ["/markets", web.nav.markets],
        ["/learn", web.nav.learn],
        ["/brain", web.nav.brain],
        ["/dashboard", web.nav.dashboard],
      ].map(([href, label]) => (
        <Link key={href} href={href!} className="hidden rounded-full px-3 py-2 text-sm text-fg-2 transition-colors hover:text-fg sm:inline-block">
          {label}
        </Link>
      ))}
      <Link href="/connect" className="ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-bold text-black transition-transform hover:scale-[1.02]">
        {web.nav.connect} <span aria-hidden>→</span>
      </Link>
    </nav>
  );
}

/** Top card for inner pages: starfield, nav, eyebrow, fading title, lead. */
export function PageHeader({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <section className="card relative isolate overflow-hidden px-5 pb-12 pt-6 sm:px-10">
      <div className="stars pointer-events-none absolute inset-0 -z-10 opacity-60" />
      <div className="fog pointer-events-none absolute left-1/2 top-[70%] -z-10 h-48 w-[60%] -translate-x-1/2" />
      <SiteNav />
      <div className="mx-auto mt-14 max-w-3xl text-center">
        <p className="inline-flex items-center gap-2 text-sm text-fg-2">
          <span aria-hidden>✦</span> {eyebrow}
        </p>
        <h1 className="text-fade mt-3 font-[family-name:var(--font-display)] text-[clamp(2.6rem,7vw,4.8rem)] font-light leading-[0.98] tracking-[-0.04em]">{title}</h1>
        {sub ? <p className="mx-auto mt-5 max-w-xl text-pretty text-lg leading-relaxed text-fg-2">{sub}</p> : null}
        {children}
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="flex flex-col gap-4 px-4 py-8 text-sm text-fg-3 sm:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Wordmark className="text-fg-2" />
        <nav aria-label="Legal" className="flex gap-5">
          <Link href="/legal/terms" className="hover:text-fg">{web.footer.terms}</Link>
          <Link href="/legal/privacy" className="hover:text-fg">{web.footer.privacy}</Link>
          <Link href="/legal/risk" className="hover:text-fg">{web.footer.risk}</Link>
        </nav>
        <span>{web.footer.draft}</span>
      </div>
      <p>
        {web.tvNotice}{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="underline hover:text-fg">
          tradingview.com
        </a>
      </p>
    </footer>
  );
}
