"use client";
/**
 * Wallet connect + Approve for one intent (§7.3 step 4, web path).
 * Flow: POST /api/pay/:id { account } → server builds + simulates → wallet signs and sends →
 * POST /api/intents/:id/submitted → page re-renders from the server.
 * Learn mode (devnet, READY.md §2.3): POST /api/t/:id/wallet-tx returns a transaction already signed by Nana's
 * treasury as fee payer; the wallet adds its signature with signTransaction and the page sends it as-is.
 * The page never builds or edits the transaction and shows no AI text.
 */
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { VersionedTransaction } from "@solana/web3.js";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { ConnectionProvider, WalletProvider, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { web } from "@nana/copy";

const a = web.approve;
type Stage = "idle" | "building" | "signing" | "reporting";
type Mode = "pay" | "learn";

// The wallet reads the network from this address (wallet-standard getChainForEndpoint).
const ENDPOINT = { mainnet: "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" } as const;

const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;
const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));

function Inner({ id, mode }: { id: string; mode: Mode }) {
  const router = useRouter();
  const { connection } = useConnection();
  const { wallets, wallet, select, connect, connecting, disconnect, publicKey, sendTransaction, signTransaction } = useWallet();
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [wantConnect, setWantConnect] = useState(false);

  const usable = useMemo(
    () => wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable),
    [wallets],
  );

  // select() is async state; connect once the chosen adapter is in place.
  useEffect(() => {
    if (!wantConnect || !wallet || publicKey || connecting) return;
    setWantConnect(false);
    connect().catch(() => setError(a.rejected));
  }, [wantConnect, wallet, publicKey, connecting, connect]);

  async function approve() {
    if (!publicKey) return;
    setError(null);
    const account = publicKey.toBase58();
    try {
      setStage("building");
      const r = await fetch(mode === "learn" ? `/api/t/${id}/wallet-tx` : `/api/pay/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account }) });
      const body = (await r.json().catch(() => ({}))) as { transaction?: string; message?: string; code?: string };
      if (!r.ok || !body.transaction) {
        setStage("idle");
        setError(body.message ?? web.approve.states.offline.d);
        if (body.code === "INTENT_EXPIRED" || body.code === "INTENT_USED") router.refresh();
        return;
      }
      setStage("signing");
      const tx = VersionedTransaction.deserialize(b64ToBytes(body.transaction));
      let signature: string;
      try {
        if (mode === "learn") {
          // Keep the treasury's fee-payer signature: sign only, then send the exact bytes.
          if (!signTransaction) throw new Error("no signTransaction");
          const signed = await signTransaction(tx);
          signature = await connection.sendRawTransaction(signed.serialize(), { maxRetries: 3 });
        } else {
          signature = await sendTransaction(tx, connection);
        }
      } catch {
        setStage("idle");
        setError(a.rejected);
        return;
      }
      setStage("reporting");
      await fetch(`/api/intents/${id}/submitted`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature, account }) }).catch(() => null);
      router.refresh();
    } catch {
      setStage("idle");
      setError(web.approve.states.offline.d);
    }
  }

  const busy = stage !== "idle";
  const label = stage === "building" ? a.building : stage === "signing" ? a.signing : stage === "reporting" ? a.reporting : mode === "learn" ? a.byo.approve : a.approve;

  return (
    <div className="flex flex-col gap-4">
      {!publicKey ? (
        usable.length ? (
          <div>
            <p className="mb-3 text-sm text-fg-2">{a.pick}</p>
            <ul className="flex flex-col gap-2">
              {usable.map((w) => (
                <li key={w.adapter.name}>
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => {
                      setError(null);
                      select(w.adapter.name as WalletName);
                      setWantConnect(true);
                    }}
                    className="glass flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left text-lg font-medium text-fg transition-colors hover:bg-white/[0.08] disabled:opacity-60"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data: URIs from the extension */}
                    <img src={w.adapter.icon} alt="" width={28} height={28} className="size-7 rounded-md" />
                    {w.adapter.name}
                    <span className="ml-auto text-sm text-fg-3">{a.connect}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="rounded-2xl border border-line-strong bg-white/[0.03] p-4 leading-relaxed text-fg-2">{mode === "learn" ? a.byo.noWallet : a.noWallet}</p>
            <OpenInWallet />
          </div>
        )
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/[0.03] px-4 py-3">
            <span className="flex items-center gap-2 text-fg-2">
              <span className="size-2 rounded-full bg-learn" aria-hidden />
              {a.connectedAs} <code className="font-mono text-fg">{short(publicKey.toBase58())}</code>
            </span>
            <button type="button" onClick={() => void disconnect()} disabled={busy} className="min-h-11 rounded-full px-3 text-sm text-fg-2 underline-offset-4 hover:text-fg hover:underline disabled:opacity-50">
              {a.disconnect}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void approve()}
            disabled={busy}
            aria-busy={busy}
            className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-white px-6 text-lg font-bold text-black transition-transform active:scale-[0.99] disabled:opacity-70"
          >
            {busy ? <span className="size-4 animate-spin rounded-full border-2 border-black/30 border-t-black" aria-hidden /> : null}
            <span aria-live="polite">{label}</span>
          </button>
        </>
      )}
      {error ? (
        <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/[0.07] p-4 leading-relaxed text-amber-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Phones have no wallet extension: offer to open this same page inside the wallet app's own browser,
 * where the wallet is injected. Formats from the wallets' docs (both parameters URL-encoded):
 * https://docs.phantom.com/phantom-deeplinks/other-methods/browse  → https://phantom.com/ul/browse/<url>?ref=<ref>
 * https://docs.solflare.com/solflare/technical/deeplinks/other-methods/browse → https://solflare.com/ul/v1/browse/<url>?ref=<ref>
 * The link id in the URL is what authorizes the bet, so no sign-in cookie is needed in the wallet's browser.
 */
function OpenInWallet() {
  const [here, setHere] = useState<{ url: string; ref: string } | null>(null);
  useEffect(() => setHere({ url: encodeURIComponent(window.location.href), ref: encodeURIComponent(window.location.origin) }), []);
  if (!here) return null;
  const btn = "inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong px-5 text-sm font-bold hover:bg-white/5";
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-fg-3">{a.openIn.t}</p>
      <div className="flex flex-wrap gap-2">
        <a className={btn} href={`https://phantom.com/ul/browse/${here.url}?ref=${here.ref}`}>{a.openIn.phantom}</a>
        <a className={btn} href={`https://solflare.com/ul/v1/browse/${here.url}?ref=${here.ref}`}>{a.openIn.solflare}</a>
      </div>
    </div>
  );
}

export function ApprovePanel({ id, network, mode = "pay" }: { id: string; network: "mainnet" | "devnet"; mode?: Mode }) {
  return (
    <ConnectionProvider endpoint={ENDPOINT[network]}>
      {/* [] = Wallet Standard auto-detect (Phantom, Solflare, Backpack). No autoConnect: the user chooses. */}
      <WalletProvider wallets={[]} autoConnect={false}>
        <Inner id={id} mode={mode} />
      </WalletProvider>
    </ConnectionProvider>
  );
}
