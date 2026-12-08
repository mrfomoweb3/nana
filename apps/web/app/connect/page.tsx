import type { Metadata } from "next";
import Link from "next/link";
import { web } from "@nana/copy";
import { ChatGPTLogo, ClaudeLogo } from "@/components/BrandLogos";
import { CopyField } from "@/components/CopyField";
import { Head } from "@/components/Heads";
import { PageHeader, SiteFooter } from "@/components/Site";

export const metadata: Metadata = {
  title: "Add Nana to Claude or ChatGPT",
  description: "Paste one link, sign in, then say hello. About two minutes.",
};

/**
 * Host setup steps (§9). Menus change; these follow the hosts' own help pages:
 * VERIFY Claude: https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp
 * VERIFY ChatGPT: https://platform.openai.com/docs/guides/developer-mode
 * Screenshots get added Dec 5 (§9), once the production URL is live.
 */
const c = web.connect;

function Host({ id, host, url }: { id: string; host: (typeof c)["claude"] | (typeof c)["chatgpt"]; url: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="card scroll-mt-4 p-6 sm:p-9">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-h`} className="flex items-center gap-4 font-[family-name:var(--font-display)] text-4xl font-light tracking-tight">
          <span className={`grid size-14 shrink-0 place-items-center rounded-2xl border ${id === "claude" ? "border-[#D97757]/30 bg-[#D97757]/10" : "border-line-strong bg-white/[0.06] text-white"}`}>
            {id === "claude" ? <ClaudeLogo size={30} /> : <ChatGPTLogo size={30} />}
          </span>
          {host.name}
        </h2>
        <p className="text-sm text-fg-3">{host.plan}</p>
      </div>

      <div className="mt-6">
        <p className="mb-2 text-sm text-fg-2">{c.urlLabel}</p>
        <CopyField value={url} label={c.urlLabel} copy={c.copy} copied={c.copied} />
      </div>

      <ol className="mt-8 flex flex-col gap-5">
        {host.steps.map((s, i) => (
          <li key={s.t} className="flex gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line-strong font-[family-name:var(--font-display)] text-lg text-fg" aria-hidden>
              {i + 1}
            </span>
            <div className="pt-1.5">
              <p className="text-lg font-medium text-fg">{s.t}</p>
              <p className="mt-1 leading-relaxed text-fg-2">{s.d}</p>
            </div>
          </li>
        ))}
        <li className="flex gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-lg text-black" aria-hidden>
            ✓
          </span>
          <div className="min-w-0 flex-1 pt-1.5">
            <p className="text-lg font-medium text-fg">{c.firstPromptLabel}</p>
            <div className="mt-3 flex items-center gap-3">
              <Head n={28} size={36} />
              <p className="glass rounded-2xl rounded-bl-md px-4 py-3 text-fg">“{c.firstPrompt}”</p>
            </div>
          </div>
        </li>
      </ol>
    </section>
  );
}

export default function ConnectPage() {
  const url = `${process.env.APP_URL ?? "http://localhost:8787"}/mcp`;
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={c.eyebrow} title={c.title} sub={c.sub}>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="#claude" className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-white pl-4 pr-6 font-bold text-black">
            <ClaudeLogo size={20} /> {c.claude.name} <span aria-hidden>↓</span>
          </a>
          <a href="#chatgpt" className="glass inline-flex min-h-12 items-center gap-2.5 rounded-full pl-4 pr-6 font-bold text-fg">
            <ChatGPTLogo size={20} /> {c.chatgpt.name} <span aria-hidden>↓</span>
          </a>
        </div>
      </PageHeader>

      <div className="grid gap-2 lg:grid-cols-2">
        <Host id="claude" host={c.claude} url={url} />
        <Host id="chatgpt" host={c.chatgpt} url={url} />
      </div>

      <p className="px-4 py-2 text-center text-sm text-fg-3 sm:px-10">{c.menusMove}</p>

      <section aria-labelledby="after-h" className="card px-5 py-12 sm:px-10">
        <p className="flex items-center gap-2 text-sm text-fg-2">
          <span aria-hidden>✦</span> {c.eyebrow}
        </p>
        <h2 id="after-h" className="text-fade mt-2 font-[family-name:var(--font-display)] text-[clamp(2.2rem,4.5vw,3.2rem)] font-light leading-[1.02] tracking-[-0.03em]">
          {c.after.title}
        </h2>
        <ul className="mt-8 grid gap-2 md:grid-cols-3">
          {c.after.items.map((x, i) => (
            <li key={x.t} className="rounded-3xl border border-line bg-white/[0.02] p-6">
              <span className="font-[family-name:var(--font-display)] text-sm text-fg-3">0{i + 1}</span>
              <p className="mt-3 text-xl font-medium text-fg">{x.t}</p>
              <p className="mt-2 leading-relaxed text-fg-2">{x.d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap items-center gap-4 rounded-3xl border border-learn/25 bg-learn/[0.06] p-5">
          <p className="flex-1 text-fg-2">
            <span aria-hidden>🧪 </span>
            {c.kids}
          </p>
          <Link href="/leaderboard" className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm font-bold text-fg hover:bg-white/5">
            {c.kidsLink} <span aria-hidden className="ml-1.5">→</span>
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
