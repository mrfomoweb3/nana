import type { Metadata } from "next";
import { web } from "@nana/copy";
import { LoginForm } from "@/components/auth/LoginForm";
import { PageHeader } from "@/components/Site";

export const metadata: Metadata = { title: "Sign in · Nana", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

async function emailEnabled(): Promise<boolean> {
  const api = process.env.NANA_API_URL;
  if (!api) return false;
  try {
    const r = await fetch(`${api}/api/login-options`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    return r.ok ? Boolean(((await r.json()) as { email?: boolean }).email) : false;
  } catch {
    return false;
  }
}

/** Opened by the OAuth flow (Claude / ChatGPT). The signed query in the URL carries the flow. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const inFlow = typeof q.sig === "string" && typeof q.client_id === "string";
  return (
    <main className="flex w-full flex-col gap-2 py-2">
      <PageHeader eyebrow={web.login.eyebrow} title={web.login.title} sub={inFlow ? web.login.sub : web.login.subDirect} />
      <section className="card mx-auto w-full max-w-xl p-6 sm:p-9">
        {/* In the Claude/ChatGPT flow the server redirects after sign-in; opened directly, go to the dashboard. */}
        <LoginForm email={await emailEnabled()} next={inFlow ? undefined : "/dashboard"} />
      </section>
    </main>
  );
}
