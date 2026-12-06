import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { and, count, eq, isNotNull } from "@nana/db";
import { z } from "zod";
import { chat, money } from "@nana/copy";
import { lessonsProgress, wallets } from "@nana/db";
import type { Deps, Network } from "../../deps.js";
import { demoWallet } from "../../services/learn.js";
import { defineTool } from "../define.js";
import { ok } from "../result.js";

async function usdcBalance(d: Deps, network: Network, owner: string): Promise<bigint | null> {
  try {
    const ata = getAssociatedTokenAddressSync(new PublicKey(d.usdcMint[network]), new PublicKey(owner), false);
    const r = await d.conn[network].getTokenAccountBalance(ata);
    return BigInt(r.value.amount);
  } catch (err) {
    // a missing token account means zero; anything else is "unknown"
    return String(err).includes("could not find account") ? 0n : null;
  }
}

export const startTool = defineTool({
  name: "nana_start",
  title: "Start with Nana",
  description: "Call first. Who the person is to Nana, their demo money, how Nana works in three lines, and a good next step.",
  kind: "read",
  widget: "portfolio-card",
  input: z.object({}),
  async run(_a, { d, s }) {
    const ws = await d.db.select().from(wallets).where(eq(wallets.userId, s.userId));
    // First call creates and funds the practice wallet, so a brand-new guest can bet straight away.
    const demo = ws.find((w) => w.network === "devnet" && w.kind === "demo") ?? (await demoWallet(d, s.userId).then((w) => ({ pubkey: w.keypair.publicKey.toBase58() })).catch(() => undefined));
    const linked = s.type === "learner_child" ? undefined : ws.find((w) => w.network === "mainnet" && w.kind === "linked");
    const [demoBal, realBal] = await Promise.all([
      demo ? usdcBalance(d, "devnet", demo.pubkey) : Promise.resolve(null),
      linked ? usdcBalance(d, "mainnet", linked.pubkey) : Promise.resolve(null),
    ]);
    const [done] = await d.db
      .select({ n: count() })
      .from(lessonsProgress)
      .where(and(eq(lessonsProgress.userId, s.userId), isNotNull(lessonsProgress.completedAt)));
    const lessonsDone = Number(done?.n ?? 0);
    const realReady = s.type !== "learner_child" && s.realGateAt !== null;
    const lines = [`Hi ${s.nickname}!`];
    lines.push(demoBal === null ? "Your demo money is being set up." : `You have ${money(demoBal, "learn")} to practise with.`);
    if (realReady) lines.push(realBal === null ? "Real money: link a wallet when you're ready." : `Real wallet: ${money(realBal, "real")} USDC.`);
    lines.push(...chat.start.how);
    const next = "Ask me: what's SOL doing this hour?";
    lines.push(`Next: ${next}`, chat.start.dashboard(`${d.env.WEB_URL.replace(/\/$/, "")}/dashboard`));
    return ok("learn", lines, {
      account: { type: s.type, nickname: s.nickname },
      balances: { learn: demoBal, real: realReady ? realBal : null },
      linkedWallet: linked?.pubkey ?? null,
      lessonsDone,
      realModeReady: realReady,
      next,
    });
  },
});
