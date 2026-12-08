"use client";
import { useState } from "react";
import { web } from "@nana/copy";
import { authClient, followRedirect } from "@/lib/auth-client";

const L = web.login;
const field =
  "min-h-12 w-full rounded-2xl border border-line-strong bg-white/[0.03] px-4 text-lg text-fg placeholder:text-fg-3 focus:border-white/40 focus:outline-none";
const primary = "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-white px-6 font-bold text-black disabled:opacity-60";
const secondary = "glass inline-flex min-h-12 w-full items-center justify-center rounded-full px-6 font-bold text-fg disabled:opacity-60";

export function LoginForm({ email: emailOn, next }: { email: boolean; next?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [haveCode, setHaveCode] = useState(false);
  const [code, setCode] = useState("");

  async function run(fn: () => Promise<{ data: unknown; error: unknown }>) {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r.error) throw r.error;
      if (followRedirect(r.data)) return;
      if (next) window.location.href = next;
      else setBusy(false);
    } catch {
      setError(L.failed);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button type="button" className={primary} disabled={busy} onClick={() => void run(() => authClient.signIn.anonymous())}>
          {busy ? L.working : L.guest}
        </button>
        <p className="mt-2 text-center text-sm text-fg-2">{L.guestNote}</p>
      </div>

      {/* Same profile as another chat or browser: one-time sync code from the profile there. */}
      <div className="rounded-3xl border border-line bg-white/[0.02] p-4">
        {!haveCode ? (
          <button type="button" className={secondary} disabled={busy} onClick={() => setHaveCode(true)}>
            {L.haveProfile}
          </button>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => authClient.$fetch("/sign-in/sync-code", { method: "POST", body: { code } }) as Promise<{ data: unknown; error: unknown }>);
            }}
          >
            <p className="text-sm leading-relaxed text-fg-2">{L.haveProfileNote}</p>
            <label className="text-sm text-fg-2" htmlFor="sync">
              {L.syncLabel}
            </label>
            <input
              id="sync"
              required
              autoComplete="one-time-code"
              autoCapitalize="characters"
              placeholder={L.syncPlaceholder}
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
              className={`${field} font-mono tracking-[0.3em]`}
            />
            <button type="submit" className={primary} disabled={busy || code.replace(/-/g, "").length !== 6}>
              {busy ? L.working : L.useCode}
            </button>
          </form>
        )}
      </div>

      <div className="flex items-center gap-3 text-sm text-fg-3" aria-hidden>
        <span className="h-px flex-1 bg-white/10" /> {L.or} <span className="h-px flex-1 bg-white/10" />
      </div>

      {!emailOn ? (
        <p className="text-fg-2">{L.emailOff}</p>
      ) : !sent ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            void authClient.emailOtp
              .sendVerificationOtp({ email, type: "sign-in" })
              .then((r) => {
                if (r.error) throw r.error;
                setSent(true);
              })
              .catch(() => setError(L.failed))
              .finally(() => setBusy(false));
          }}
        >
          <label className="text-sm text-fg-2" htmlFor="email">
            {L.emailLabel}
          </label>
          <input id="email" type="email" required autoComplete="email" inputMode="email" placeholder={L.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          <button type="submit" className={secondary} disabled={busy || !email}>
            {busy ? L.working : L.sendCode}
          </button>
          <p className="text-sm text-fg-3">{L.adultsNote}</p>
        </form>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => authClient.signIn.emailOtp({ email, otp }));
          }}
        >
          <p className="text-fg-2">{L.codeSent.replace("{email}", email)}</p>
          <label className="text-sm text-fg-2" htmlFor="otp">
            {L.codeLabel}
          </label>
          <input id="otp" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className={`${field} tracking-[0.4em]`} />
          <button type="submit" className={primary} disabled={busy || otp.length !== 6}>
            {busy ? L.working : L.verify}
          </button>
        </form>
      )}

      {error ? (
        <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/[0.07] p-4 text-amber-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}
