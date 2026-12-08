import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { web } from "@nana/copy";
import { PageHeader, SiteFooter } from "@/components/Site";

/** /legal/terms, /legal/privacy, /legal/risk (footer links). Plain words; draft, not legal advice. */
const P = web.legal.pages;
type Slug = keyof typeof P;
const isSlug = (s: string): s is Slug => Object.hasOwn(P, s);

export const dynamicParams = false;
export const generateStaticParams = () => (Object.keys(P) as Slug[]).map((slug) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: isSlug(slug) ? `${P[slug].title} · Nana` : "Nana" };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  const page = P[slug];
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={web.legal.eyebrow} title={page.title} sub={page.updated} />
      <article className="card p-6 sm:p-9">
        <div className="mx-auto flex max-w-2xl flex-col gap-8">
          {page.sections.map((x) => (
            <section key={x.h}>
              <h2 className="text-xl font-bold text-fg">{x.h}</h2>
              <p className="mt-2 text-pretty text-lg leading-relaxed text-fg-2">{x.p}</p>
            </section>
          ))}
          <Link href="/" className="text-fg-2 underline underline-offset-4 hover:text-fg">
            ← {web.legal.back}
          </Link>
        </div>
      </article>
      <SiteFooter />
    </main>
  );
}
