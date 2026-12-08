import type { Metadata } from "next";
import { web } from "@nana/copy";
import { PageHeader } from "@/components/Site";
import { LinkSignIn } from "@/components/auth/LinkSignIn";

/** /link?code=… — the "Open my dashboard" link from chat: signs this browser in as the same profile, once. */
export const metadata: Metadata = { title: "Opening your dashboard · Nana", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default function LinkPage() {
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={web.login.eyebrow} title={web.login.title} />
      <section className="card mx-auto w-full max-w-xl p-6 sm:p-9">
        <LinkSignIn />
      </section>
    </main>
  );
}
