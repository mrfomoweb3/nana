"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { web } from "@nana/copy";
import { authClient } from "@/lib/auth-client";

const L = web.login;

/** Redeems the one-time code from the URL, then opens the dashboard. The code is removed from the address bar first. */
export function LinkSignIn() {
  const [failed, setFailed] = useState(false);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const code = new URLSearchParams(window.location.search).get("code") ?? "";
    window.history.replaceState(null, "", "/link");
    if (!code) return void setFailed(true);
    void (authClient.$fetch("/sign-in/sync-code", { method: "POST", body: { code } }) as Promise<{ error: unknown }>)
      .then((r) => {
        if (r.error) throw r.error;
        window.location.href = "/dashboard";
      })
      .catch(() => setFailed(true));
  }, []);
  if (!failed)
    return (
      <p className="flex items-center gap-2 text-lg text-fg-2" role="status">
        <span className="size-4 animate-spin rounded-full border-2 border-white/25 border-t-white" aria-hidden />
        {L.linking}
      </p>
    );
  return (
    <div className="flex flex-col gap-4" role="alert">
      <p className="text-lg leading-relaxed text-fg-2">{L.linkFailed}</p>
      <Link href="/login" className="inline-flex min-h-12 w-fit items-center rounded-full bg-white px-6 font-bold text-black">
        {L.verify}
      </Link>
    </div>
  );
}
