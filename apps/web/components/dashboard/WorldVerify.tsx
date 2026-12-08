"use client";
/**
 * "Verify I'm human" with World ID 4.0 (partner tech: World). The server signs the request (GET /api/me/world,
 * signal = this person's id) and checks the proof with World before marking the profile (POST /api/me/world),
 * so the signing key never reaches the browser. IDKit API: @worldcoin/idkit 4.6.0 dist/index.d.ts.
 */
import { useState } from "react";
import { IDKitRequestWidget, proofOfHuman, type IDKitResult, type RpContext } from "@worldcoin/idkit";
import { web } from "@nana/copy";

const H = web.profile.human;
type WorldRequest = { app_id: `app_${string}`; action: string; environment: "production" | "staging"; signal: string; rp_context: RpContext };

async function post(path: string, body: unknown) {
  const r = await fetch(`/api${path}`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { message?: string };
  if (!r.ok) throw new Error(j.message ?? H.failed);
}

export function WorldVerify({ onVerified }: { onVerified: () => void }) {
  const [req, setReq] = useState<WorldRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch("/api/me/world", { credentials: "include", cache: "no-store" });
      const j = (await r.json()) as WorldRequest & { message?: string };
      if (!r.ok) throw new Error(j.message ?? H.failed);
      setReq(j);
      setOpen(true);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        className="inline-flex min-h-9 items-center rounded-full border border-line-strong px-4 text-sm font-bold hover:bg-white/5 disabled:opacity-60"
      >
        {busy ? H.opening : H.verify}
      </button>
      <p className="max-w-sm text-xs text-fg-3">{note ?? H.why}</p>
      {req ? (
        <IDKitRequestWidget
          open={open}
          onOpenChange={setOpen}
          app_id={req.app_id}
          action={req.action}
          rp_context={req.rp_context}
          environment={req.environment}
          // v4 proofs only: the server accepts protocol 4.0 results (services/world.ts).
          allow_legacy_proofs={false}
          preset={proofOfHuman({ signal: req.signal })}
          handleVerify={(result: IDKitResult) => post("/me/world", result)}
          onSuccess={() => {
            setNote(H.done);
            onVerified();
          }}
          onError={() => setNote(H.failed)}
        />
      ) : null}
    </div>
  );
}
