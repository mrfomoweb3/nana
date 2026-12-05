"use client";
import { useState } from "react";
import { web } from "@nana/copy";
import { authClient, followRedirect } from "@/lib/auth-client";

const C = web.consent;

/** POST /oauth2/consent; oauthProviderClient adds the signed oauth_query from this page's URL. */
export function ConsentForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(accept: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await authClient.$fetch("/oauth2/consent", { method: "POST", body: { accept } });
      if (r.error) throw r.error;
      if (!followRedirect(r.data)) throw new Error("no redirect");
    } catch {
      setError(C.failed);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <button type="button" disabled={busy} onClick={() => void answer(true)} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-white px-6 font-bold text-black disabled:opacity-60">
          {busy ? C.working : C.allow}
        </button>
        <button type="button" disabled={busy} onClick={() => void answer(false)} className="glass inline-flex min-h-12 flex-1 items-center justify-center rounded-full px-6 font-bold text-fg disabled:opacity-60">
          {C.deny}
        </button>
      </div>
      {error ? (
        <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/[0.07] p-4 text-amber-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}
