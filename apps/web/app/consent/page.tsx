import type { Metadata } from "next";
import { web } from "@nana/copy";
import { ConsentForm } from "@/components/auth/ConsentForm";
import { PageHeader } from "@/components/Site";

export const metadata: Metadata = { title: "Allow access · Nana", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const C = web.consent;

export default function ConsentPage() {
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={C.eyebrow} title={C.title} />
      <section className="card mx-auto w-full max-w-xl p-6 sm:p-9">
        <p className="text-lg text-fg">{C.sub}</p>
        <ul className="mt-4 flex flex-col gap-3">
          {C.items.map((it) => (
            <li key={it} className="flex gap-3 leading-relaxed text-fg-2">
              <span aria-hidden className="text-fg">
                ✓
              </span>
              {it}
            </li>
          ))}
        </ul>
        <p className="mt-5 rounded-2xl border border-learn/25 bg-learn/[0.06] p-4 leading-relaxed text-fg-2">{C.never}</p>
        <div className="mt-6">
          <ConsentForm />
        </div>
      </section>
    </main>
  );
}
