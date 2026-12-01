import evidence from "@/data/evidence.json";

export const report = evidence.report;

type Hop = { chainId: number; hash: string; blockTimestamp: number; seenAt?: number };
type Trace = {
  origin: { chainId: number; hash: string; blockTimestamp: number; minedAt?: number };
  checked?: Hop & { verdict: number; rule: number; fired: boolean };
  vetoes: Hop[];
  onChainSeconds?: Record<string, number>;
  wallMs?: Record<string, number>;
};
type Attempt = { label: string; hash: string; chainId: number; reverted: boolean; reason?: string };
type Run = { file: string; version: number; scenario: string; trace?: Trace; firstPool?: Trace; secondPool?: Trace; attempts?: Attempt[]; loops?: Trace[] };

export const runs = evidence.runs as unknown as Run[];

/** Every full loop recorded (origin -> Lasna -> both guardians), newest replays and the latency series. */
export function allLoops(): Trace[] {
  const out: Trace[] = [];
  for (const r of runs) {
    for (const t of [...(r.loops ?? []), r.trace, r.secondPool]) if (t && t.vetoes?.length === 2) out.push(t);
  }
  return out;
}

/** Replays against the deployed (v2) contracts, newest first. */
export function replays() {
  return runs.filter((r) => r.version === 2 && r.scenario !== "latency").reverse();
}

export type Moonwell = { chain: string; total: number; atP50: number; p50Seconds: number; distribution: Record<string, number>; elevenPlus: number; loops: number };
export const moonwell = report.moonwell as Moonwell;

/**
 * Moonwell wrsETH exploit, Base, 4 Nov 2025 (forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017).
 * Bad print at 05:44:55 UTC; the 12 exploit transactions sorted by time.
 */
export const MOONWELL = [
  { at: "05:44:57", offset: 2, borrowed: "1,206,000 cbXRP" },
  { at: "05:44:59", offset: 4, borrowed: "80,000 EURC" },
  { at: "05:45:01", offset: 6, borrowed: "73,300 EURC" },
  { at: "05:45:03", offset: 8, borrowed: "80,000 USDC" },
  { at: "05:45:05", offset: 10, borrowed: "101,000 AERO" },
  { at: "05:45:11", offset: 16, borrowed: "21 wstETH" },
  { at: "05:45:13", offset: 18, borrowed: "20.5 wstETH" },
  { at: "05:45:15", offset: 20, borrowed: "20.5 wstETH" },
  { at: "05:45:17", offset: 22, borrowed: "24 cbETH" },
  { at: "05:45:19", offset: 24, borrowed: "24 cbETH" },
  { at: "05:45:21", offset: 26, borrowed: "20 wstETH" },
  { at: "05:45:23", offset: 28, borrowed: "101,000 AERO" },
];

export type Incident = {
  id: string;
  name: string;
  where: string;
  date: string;
  claim: string;
  claimNote: string;
  reality: string;
  realityNote: string;
  cost: string;
  gainsay: string;
  rule: "Gross" | "Peg" | "None";
  direction: "above" | "below" | "wick";
  sources: { label: string; href: string }[];
};

export const INCIDENTS: Incident[] = [
  {
    id: "wrseth",
    name: "Moonwell wrsETH",
    where: "Base",
    date: "4 Nov 2025",
    claim: "1,649,934.6 ETH",
    claimNote: "per wrsETH, at 05:44:55 UTC",
    reality: "about 1 ETH",
    realityNote: "on every pool",
    cost: "$3.7M bad debt. The first borrow landed 2 seconds after the print; 11 more followed.",
    gainsay: "Oracle above market by 10x or more on one pool: new collateral and borrowing pause on every chain.",
    rule: "Gross",
    direction: "above",
    sources: [{ label: "Moonwell forum post-mortem", href: "https://forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017" }],
  },
  {
    id: "cbeth",
    name: "Moonwell cbETH",
    where: "Base",
    date: "15 Feb 2026",
    claim: "$1.12",
    claimNote: "per cbETH, after MIP-X43",
    reality: "about $2,200",
    realityNote: "market price",
    cost: "1,096.317 cbETH seized by liquidators, $1,779,044 bad debt. The fix waited on a governance vote and a timelock.",
    gainsay: "Oracle below market: liquidations pause, and so does borrowing of the underpriced asset.",
    rule: "Gross",
    direction: "below",
    sources: [
      { label: "The Block", href: "https://www.theblock.co/post/390302/defi-lending-protocol-moonwell-hit-with-1-8-million-bad-debt-after-oracle-misconfiguration" },
      { label: "Decrypt", href: "https://decrypt.co/358374/oracle-error-leaves-defi-lender-moonwell-1-8-million-bad-debt" },
    ],
  },
  {
    id: "resolv",
    name: "Resolv wstUSR",
    where: "Ethereum",
    date: "22 Mar 2026",
    claim: "$1.13",
    claimNote: "oracle mark",
    reality: "about $0.63",
    realityNote: "secondary market",
    cost: "Traders bought cheap and borrowed at the oracle price. Fluid absorbed over $10M of bad debt in a day; 15 Morpho vaults were exposed.",
    gainsay: "Every fresh pool, at least two (one per chain here), 3% or more under the oracle: the peg rule fires.",
    rule: "Peg",
    direction: "above",
    sources: [
      { label: "BlockBeats (via The Defiant)", href: "https://en.theblockbeats.news/news/61670" },
      { label: "Pharos case study", href: "https://pharos.watch/learn/case-studies/usr-resolv-2026/" },
    ],
  },
  {
    id: "xusd",
    name: "Stream xUSD",
    where: "Morpho, Euler, Silo",
    date: "4 Nov 2025",
    claim: "$1.00",
    claimNote: "hardcoded",
    reality: "$0.26",
    realityNote: "24-hour low",
    cost: "Liquidations never fired, so borrowers drained the USDC lenders had supplied. Pharos maps about $285M of linked debt.",
    gainsay: "Same peg rule: the pools disagree with the hardcoded dollar, so posting xUSD and borrowing against it stop.",
    rule: "Peg",
    direction: "above",
    sources: [{ label: "Pharos case study", href: "https://pharos.watch/learn/case-studies/stream-elixir-contagion-2025/" }],
  },
  {
    id: "usde",
    name: "USDe on Binance",
    where: "one venue",
    date: "10 Oct 2025",
    claim: "$1.00",
    claimNote: "Aave's hardcoded USDe",
    reality: "$0.65",
    realityNote: "on Binance only",
    cost: "Here the hardcoding helped: Ethena counts about $19K of USDe liquidated on Aave in that hour.",
    gainsay: "One venue alone is a wick. Gainsay records the check and pauses nothing.",
    rule: "None",
    direction: "wick",
    sources: [{ label: "Ethena governance analysis", href: "https://gov.ethenafoundation.com/t/usde-analysis-during-the-oct-10th-11th-volatility-event/706" }],
  },
];

export const LIMITS = [
  {
    title: "It cannot stop a transaction that lands before its own loop completes.",
    body: "Moonwell's first borrow landed 2 seconds after the print. In a loop that takes +2 s that one still gets through; the next 11 do not.",
  },
  {
    title: "Lasna sometimes stalls.",
    body: "In 1 of 41 measured loops Lasna took about 29 seconds to react, and in that loop every Moonwell borrow would have landed first. The stall is in the published numbers, not filtered out.",
  },
  {
    title: "It does not catch the oracle and the pools moving together.",
    body: "If an attacker pushes a thin pool and the oracle reads that same pool, they agree. Watching pools on two chains raises the cost; it does not remove it.",
  },
  {
    title: "A pushed pool can cause a pause.",
    body: "A pool only votes if its in-range liquidity clears a floor, but that floor is Uniswap's raw L, not dollars, and a concentrated position can clear it cheaply. A pause never moves funds, and only an admin lifts it.",
  },
  {
    title: "The price feed here is a stand-in.",
    body: "Nobody runs a Chainlink feed for test tokens, so the operator posts it. It emits Chainlink's exact AnswerUpdated event; everything downstream is real.",
  },
];
