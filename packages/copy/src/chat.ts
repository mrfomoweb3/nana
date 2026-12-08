/** Lines the chat tools send back (PRD §6). Short, plain, numbers first. Money already formatted by the caller. */
const usd = (x: number) => (x >= 1000 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`);
const mins = (m: number) => (m >= 90 ? `${Math.round(m / 60)} hours` : `${Math.max(1, Math.round(m))} minute${Math.round(m) === 1 ? "" : "s"}`);

export const NOT_ADVICE = "Not financial advice. It's demo money, so it's a safe place to practise.";

export const chat = {
  explain: {
    now: (asset: string, price: number, strike: number, minutesLeft: number) => {
      const gap = price - strike;
      const where = Math.abs(gap) < strike * 0.0002 ? `right on the ${usd(strike)} line` : `${usd(Math.abs(gap))} ${gap > 0 ? "above" : "below"} the ${usd(strike)} line`;
      return `${asset} is ${usd(price)} now on Pyth, ${where}, with ${mins(minutesLeft)} left.`;
    },
    move: (asset: string, minutesLeft: number, move: number) => `In ${mins(minutesLeft)}, ${asset} usually moves up or down by about ${usd(move)}.`,
    closed: "Trading on this market has stopped. It settles from Pyth at the closing time.",
    noChart: (marketOdds: string) => `The market says ${marketOdds} for YES. Chart data is late, so there's no trend read right now. Ask again in a minute.`,
  },
  quote: (a: { side: "yes" | "no"; pay: string; fee: string; ifRight: string; shares: string; impactPct: number }) =>
    [
      `Put ${a.pay} on ${a.side.toUpperCase()}: the fee is ${a.fee}.`,
      `If ${a.side.toUpperCase()} is right you get ${a.ifRight} (${a.shares}). If it's wrong you lose ${a.pay}.`,
      a.impactPct >= 1 ? `Your trade moves the price by about ${a.impactPct.toFixed(1)}%. A smaller amount gets a better price.` : "",
    ].filter(Boolean),
  link: (a: { url: string; summary: string; until: string }) => [
    a.summary,
    `Open this link to check and confirm: ${a.url}`,
    `It re-checks the price, then you confirm with your Nana practice wallet. Nothing to install. The link works until ${a.until}.`,
    "Nana never places a trade for you. Only your tap on that page does.",
  ],
  linkSummary: (a: { side: "yes" | "no"; pay: string; question: string; ifRight: string }) =>
    `You're betting ${a.pay} on ${a.side.toUpperCase()}: “${a.question}” If it's right you get about ${a.ifRight}. If it's wrong you lose ${a.pay}.`,
  positions: {
    none: "No open bets right now.",
    open: (a: { side: string; question: string; shares: string; value: string; cost: string }) => `• ${a.side.toUpperCase()} on “${a.question}”: ${a.shares}, worth ${a.value} now (cost ${a.cost}).`,
    resultsTitle: "Finished:",
    won: (a: { side: string; question: string; paid: string; pnl: string; proof: string }) => `• Won ✓ ${a.side.toUpperCase()} on “${a.question}”: paid ${a.paid} (${a.pnl}). ${a.proof}`,
    lost: (a: { side: string; question: string; cost: string; proof: string }) => `• Lost ✗ ${a.side.toUpperCase()} on “${a.question}”: you lost ${a.cost}. ${a.proof}`,
    waiting: (a: { side: string; question: string }) => `• Waiting: ${a.side.toUpperCase()} on “${a.question}” has closed. Nana is reading the Pyth price now.`,
    proof: (a: { price: number; strike: number; time: string }) => `Pyth said ${usd(a.price)} at ${a.time} (line ${usd(a.strike)}).`,
    tx: (url: string) => `Proof: ${url}`,
  },
  perp: {
    lead: (a: { asset: string; long: boolean; leverage: number; entry: number }) =>
      `A ${a.leverage}x ${a.long ? "long" : "short"} on ${a.asset} at ${usd(a.entry)} (Pyth now):`,
    liq: (a: { liq: number; pct: number; long: boolean }) =>
      `you'd be wiped out (liquidated) near ${usd(a.liq)}. That's a ${a.pct.toFixed(1)}% ${a.long ? "drop" : "rise"}.`,
    day: (a: { asset: string; dayPct: number; days: number }) =>
      `${a.asset} usually moves about ${a.dayPct.toFixed(1)}% in a day, so that's about ${a.days < 1 ? "less than one normal day" : `${a.days.toFixed(1)} normal days`} of moves against you.`,
    note: "This is a calculator only. Nana doesn't open perps. Real perps also charge fees and funding, so liquidation can come sooner.",
  },
  claim: {
    none: "Nothing to collect. Winnings are paid to your practice wallet automatically when a market settles.",
    paid: (a: { amount: string; question: string }) => `Paid ${a.amount} for “${a.question}”.`,
  },
  topUp: {
    done: (amount: string) => `Added ${amount}. You're back to the starting amount.`,
    full: (have: string) => `You already have ${have}. Top-ups bring you back to the starting amount once a day.`,
  },
  start: {
    how: [
      "How this works: Nana runs hourly price markets on Solana devnet, like “Will SOL be above $72.10 at 15:00 UTC?”.",
      "Ask me what a market is doing. I read the chart and the odds in plain words.",
      "Say “put 5 on yes” and I'll give you a link. You confirm there. When the hour ends, Pyth's price settles it and winners are paid automatically.",
    ],
    dashboard: (url: string) => `Your dashboard: ${url}`,
  },
  /** Profile (my_profile, set_nickname, get_sync_code). The profile is the same in every chat and on the web. */
  profile: {
    hello: (a: { name: string }) => `${a.name}'s Nana profile`,
    created: "I made your practice wallet and put demo dollars in it. It's yours in every chat where you add Nana.",
    wallet: (a: { address: string; url: string }) => `Wallet (Solana devnet): ${a.address} — ${a.url}`,
    money: (a: { balance: string; inBets: string; open: number }) => `Demo money: ${a.balance}. In open bets: ${a.inBets} (${a.open} open).`,
    record: (a: { bets: number; wins: number; pnl: string; rank: string }) => `Record: ${a.wins} won of ${a.bets} bets, profit ${a.pnl}, ${a.rank}.`,
    rank: (a: { rank: number; players: number }) => `#${a.rank} of ${a.players} on the leaderboard`,
    unranked: "not on the leaderboard yet",
    syncedEmail: (a: { email: string }) => `Signed in with ${a.email}: sign in with the same email in any chat or on the web to get this profile.`,
    syncedCode: "To use this same profile in another chat (like ChatGPT) or on the web, ask me for a sync code.",
    dashboard: (a: { url: string }) => `Open your dashboard (signs you in, works once for 10 minutes): ${a.url}`,
    nickname: (a: { name: string }) => `Done. You're ${a.name} now, in every chat and on the leaderboard.`,
    code: (a: { code: string; until: string }) => `Your sync code: ${a.code} (works once, until ${a.until}).`,
    codeHow: [
      "In another chat: add Nana, and on the Nana sign-in page pick “I already have a Nana profile”, then type the code.",
      "On the web: open the Nana dashboard sign-in page and use the same option.",
      "Keep it to yourself: anyone with the code can use your profile until it expires.",
    ],
  },
  /** Results of the in-chat bet card's own calls (the person's taps), shown to the model as plain lines. */
  card: {
    checked: "Price checked just now.",
    moved: "The price moved more than 2%. Nothing was placed. The card shows the new numbers.",
    done: (a: { shares: string; url: string }) => `Bet placed. ${a.shares} on Solana devnet: ${a.url}`,
  },
  leaderboard: {
    empty: "No Learn bets on the board yet. Place a demo-money bet to take #1.",
    title: "Top Learn players (demo money):",
    row: (a: { rank: number; name: string; pnl: string; bets: number; wins: number }) =>
      `${a.rank}. ${a.name}: ${a.pnl} (${a.wins}/${a.bets} won)`,
  },
} as const;
