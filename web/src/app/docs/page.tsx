import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Info, TriangleAlert } from "lucide-react";
import { Nav } from "@/components/Nav";
import { Code, DocsNav, OnThisPage, type TocItem } from "@/components/docs/DocsChrome";
import { BASE, LASNA, PARAMS, REPO, UNI, addrUrl, chainMeta, dep } from "@/lib/config";
import { moonwell, report } from "@/lib/evidence";

export const metadata: Metadata = { title: "Docs", description: "How Gainsay works, how to use it, how to integrate it, and where it fits." };

const TOC: TocItem[] = [
  { id: "overview", label: "Overview", group: "Introduction" },
  { id: "quick-start", label: "Quick start", group: "Introduction" },
  { id: "how-it-works", label: "How it works", group: "Concepts" },
  { id: "rules", label: "The two rules", group: "Concepts" },
  { id: "pauses", label: "What gets paused", group: "Concepts" },
  { id: "use-cases", label: "Use cases", group: "Concepts" },
  { id: "integrate", label: "Integrate a market", group: "Guides" },
  { id: "run-locally", label: "Run it yourself", group: "Guides" },
  { id: "contracts", label: "Deployed contracts", group: "Reference" },
  { id: "parameters", label: "Parameters", group: "Reference" },
  { id: "events", label: "Events", group: "Reference" },
  { id: "performance", label: "Measured latency", group: "Reference" },
  { id: "limits", label: "Limits", group: "Reference" },
  { id: "faq", label: "FAQ", group: "Reference" },
];

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-14 scroll-mt-24 border-t border-line pt-12 font-display text-[1.9rem] font-bold tracking-[-0.03em] first:border-0 first:pt-0">
      <a href={`#${id}`} className="hover:text-veto">
        {children}
      </a>
    </h2>
  );
}
const H3 = ({ children }: { children: React.ReactNode }) => <h3 className="mt-8 font-display text-lg font-semibold tracking-[-0.015em]">{children}</h3>;
const P = ({ children }: { children: React.ReactNode }) => <p className="mt-4 max-w-[70ch] leading-relaxed text-paper/80">{children}</p>;
const C = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-ink-3 px-1.5 py-0.5 font-mono text-[0.85em] text-paper">{children}</code>;

function Callout({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  return (
    <div className={`my-6 flex gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${tone === "warn" ? "border-veto/40 bg-veto/[0.06]" : "border-line bg-ink-2"}`}>
      {tone === "warn" ? <TriangleAlert size={17} className="mt-0.5 shrink-0 text-veto" aria-hidden /> : <Info size={17} className="mt-0.5 shrink-0 text-muted" aria-hidden />}
      <div className="text-paper/85">{children}</div>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="my-6 overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-ink-2 text-left text-xs text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              {r.map((c, j) => (
                <td key={j} className="px-4 py-2.5 text-paper/85">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const USE_CASES: { title: string; problem: string; how: string; status: "Demonstrated" | "Fits as is" | "Needs adaptation" }[] = [
  { title: "Oracle malfunction", problem: "A feed reports a wildly wrong price, like Moonwell's wrsETH at 1,649,934 ETH.", how: "Gross rule on the feed update itself; borrowing and new collateral pause on every chain.", status: "Demonstrated" },
  { title: "Misconfigured oracle after an upgrade", problem: "A governance change prices cbETH at $1.12; liquidators seize collateral for pennies while the fix waits on a timelock.", how: "Gross rule, oracle below market: liquidations and borrowing of the asset pause until an admin lifts them.", status: "Demonstrated" },
  { title: "Depeg behind a hardcoded oracle", problem: "A yield dollar is hardcoded at $1 or $1.13 while it trades at $0.63, and borrowers drain lenders (Resolv, Stream xUSD).", how: "Peg rule: when every fresh pool agrees it is 3% or more off, posting it and borrowing against it pause.", status: "Demonstrated" },
  { title: "Ignoring a one-venue wick", problem: "One venue dumps (USDe at $0.65 on Binance) while the asset is fine everywhere else; pausing would be a false alarm.", how: "One pool disagreeing is not enough for the peg rule; Gainsay records a Checked event and pauses nothing.", status: "Demonstrated" },
  { title: "One market on several chains", problem: "The same asset is listed on Base and on another chain; a human pauses each one separately (Moonwell paused Base and Optimism).", how: "Every veto goes to every registered guardian, so one reaction pauses all of them.", status: "Demonstrated" },
  { title: "Unpausing too early during an incident", problem: "An admin lifts a pause to let the market breathe while the price is still wrong.", how: "The contract listens to the comptroller's unpause events and judges again; if the disagreement is still there, it re-vetoes.", status: "Demonstrated" },
  { title: "Liquid staking and restaking tokens", problem: "LST and LRT feeds are exchange-rate math on top of an ETH price, the place both Moonwell incidents broke.", how: "List the token's pools; any print that strays 10x from them, or a sustained 3% gap, pauses the market.", status: "Fits as is" },
  { title: "Incident log for risk teams", problem: "Risk teams learn about bad prints from Twitter, after the fact.", how: "Every evaluation emits Checked with the oracle price, the pool range and the verdict: a public, on-chain feed to alert on.", status: "Fits as is" },
  { title: "Curated isolated markets (Morpho, Euler, Silo)", problem: "Curators accept collateral with fixed oracles and have no automatic brake when the market disagrees.", how: "The reactive side is unchanged; the guardian would call the curator's own lever (supply caps, LTV) instead of Compound's pause.", status: "Needs adaptation" },
  { title: "Perpetuals and other oracle-priced venues", problem: "A perp DEX settles against an oracle; a bad print opens and closes positions at the wrong price (KiloEx lost about $7.5M across three chains).", how: "Same rules; the guardian pauses new positions on that venue's own controls.", status: "Needs adaptation" },
];

const statusTone = { Demonstrated: "bg-ok/10 text-ok", "Fits as is": "bg-paper/10 text-paper", "Needs adaptation": "bg-ink-3 text-muted" } as const;

export default function DocsPage() {
  const b = report["Base Sepolia"];
  const u = report["Unichain Sepolia"];
  return (
    <>
      <Nav />
      <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_200px]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2">
            <DocsNav items={TOC} />
          </div>
        </aside>

        <main className="min-w-0 space-y-2 pb-24">
          <p className="text-sm text-muted">Documentation</p>
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.25rem)] font-bold leading-[1] tracking-[-0.035em]">Gainsay docs</h1>
          <p className="max-w-[60ch] pt-2 text-lg text-muted">A second opinion for lending oracles, enforced across chains by one Reactive Network reaction.</p>

          <details className="my-6 rounded-xl border border-line bg-ink-2 p-4 lg:hidden">
            <summary className="cursor-pointer text-sm font-medium">Contents</summary>
            <div className="mt-4">
              <DocsNav items={TOC} />
            </div>
          </details>

          <div className="pt-8">
            <H2 id="overview">Overview</H2>
            <P>
              Lending markets trust one price feed. When it is wrong, two things go badly: borrowers drain lenders against overpriced collateral, or liquidators seize collateral that is
              underpriced. Gainsay compares the feed with the live Uniswap v4 pools for the same asset. When they disagree, it pauses the actions that profit from the error, on every chain
              the market runs on, in about a second.
            </P>
            <Table
              head={["Piece", "Where", "Job"]}
              rows={[
                [<C key="r">GainsayReactive</C>, "Reactive Lasna", "Hears feed and pool events from both chains, judges, and requests callbacks."],
                [<C key="g">GainsayGuardian</C>, "Base Sepolia, Unichain Sepolia", "Holds the comptroller's pause-guardian role and carries out vetoes."],
                [<C key="c">Comptroller</C>, "Each lending chain", "A Compound v2 market; its own pause switches do the stopping."],
                [<C key="p">PoolManager</C>, "Each lending chain", "The canonical Uniswap v4 deployment; its Swap events are the market's testimony."],
              ]}
            />
            <Callout>No keeper bot, no off-chain server and no private key sit in the loop. The decision runs inside a Reactive Network transaction.</Callout>

            <H2 id="quick-start">Quick start</H2>
            <P>The fastest way to see it work is the live console. Every button sends real testnet transactions.</P>
            <ol className="mt-4 max-w-[70ch] list-decimal space-y-2 pl-5 text-paper/80">
              <li>
                Open the <Link href="/live" className="text-paper underline decoration-line-strong hover:decoration-paper">live console</Link>. The banner should read <em>Markets at rest</em>.
              </li>
              <li>Pick an incident, for example <strong>Moonwell wrsETH</strong>, and press <strong>Run it on-chain</strong>.</li>
              <li>Watch the loop: the bad print, Lasna&apos;s verdict, then both guardians pausing. Each step links to its explorer.</li>
              <li>The attacker&apos;s transactions follow and revert with <C>borrow is paused</C> or <C>mint is paused</C>.</li>
              <li>Press <strong>Reset markets</strong> when you are done.</li>
            </ol>
            <Callout>
              Optional: open <strong>Try it from your wallet</strong> while a market is paused and press <strong>Check</strong>. The comptroller answers your own address with{" "}
              <C>borrow is paused</C>.
            </Callout>

            <H2 id="how-it-works">How it works</H2>
            <ol className="mt-4 max-w-[70ch] list-decimal space-y-2 pl-5 text-paper/80">
              <li>
                A feed posts a price (<C>AnswerUpdated</C>) or a pool trades (<C>Swap</C>) on Base Sepolia or Unichain Sepolia.
              </li>
              <li>
                Reactive Network delivers the log to <C>GainsayReactive.react()</C> on Lasna, which updates its view of that asset.
              </li>
              <li>
                <C>judge()</C> compares every feed with every fresh pool and returns a verdict and a rule. It always emits <C>Checked</C>.
              </li>
              <li>
                If the verdict is new, it calls <C>requestCallbackV_1_0</C> once per guardian, so one reaction reaches both chains.
              </li>
              <li>
                Each guardian checks the callback came through Reactive&apos;s proxy from the right contract, then calls the comptroller&apos;s pause functions.
              </li>
            </ol>

            <H2 id="rules">The two rules</H2>
            <Table
              head={["Rule", "Fires when", "Catches"]}
              rows={[
                ["Gross", `Any one fresh pool is ${PARAMS.grossRatio}x or more away from the oracle`, "Malfunctions and misconfigurations"],
                ["Peg", `Every fresh pool, at least ${PARAMS.minPegVenues}, is ${PARAMS.pegBps / 100}% or more away`, "Real depegs; one pool alone is treated as a wick"],
              ]}
            />
            <P>
              A pool is <strong>fresh</strong> if it traded in the last hour and its last <C>Swap</C> reported at least <C>minLiquidity</C> of in-range liquidity. The contract counts pools,
              not chains; this deployment lists one pool per chain.
            </P>

            <H2 id="pauses">What gets paused</H2>
            <Table
              head={["Oracle vs market", "Paused", "Stays open"]}
              rows={[
                ["Oracle above market", "New collateral of that asset; borrowing on every borrowable market", "Repay, redeem, liquidations"],
                ["Oracle below market", "Liquidations (protocol-wide in Compound v2); borrowing of that asset", "Repay, redeem, new collateral"],
              ]}
            />
            <Callout tone="warn">
              The guardian can only pause. Unpausing is the comptroller admin&apos;s call, and an unpause while the price is still wrong makes Gainsay judge again and re-veto.
            </Callout>

            <H2 id="use-cases">Use cases</H2>
            <P>Ten places a second opinion on the oracle pays for itself. The tag says how far this repository takes each one today.</P>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {USE_CASES.map((uc, i) => (
                <article key={uc.title} className="rounded-xl border border-line bg-ink-2 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display font-semibold tracking-[-0.01em]">
                      <span className="tnum mr-2 font-mono text-xs text-dim">{String(i + 1).padStart(2, "0")}</span>
                      {uc.title}
                    </h3>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusTone[uc.status]}`}>{uc.status}</span>
                  </div>
                  <p className="mt-3 text-sm text-muted">{uc.problem}</p>
                  <p className="mt-2 text-sm text-paper/85">{uc.how}</p>
                </article>
              ))}
            </div>

            <H2 id="integrate">Integrate a market</H2>
            <P>For a Compound v2-style market (Moonwell and other forks expose the same pause-guardian surface):</P>
            <H3>1. Deploy the reactive contract on Reactive Network</H3>
            <Code lang="bash" code={`forge script script/DeployReactive.s.sol --rpc-url $LASNA_RPC --broadcast`} />
            <H3>2. Deploy a guardian on each lending chain and make it the pause guardian</H3>
            <Code
              lang="solidity"
              code={`GainsayGuardian g = new GainsayGuardian{ value: 0.01 ether }(
    IPayable(CALLBACK_PROXY),   // Reactive callback proxy on this chain
    REACTIVE_CONTRACT,          // only this contract may send vetoes
    IComptrollerPauseGuardian(COMPTROLLER)
);
comptroller._setPauseGuardian(address(g));   // admin call
g.mapMarket(ASSET_ID, address(cAsset));
g.setBorrowMarkets(borrowableCTokens);`}
            />
            <H3>3. Tell the reactive contract what to watch</H3>
            <Code
              lang="solidity"
              code={`rc.listAsset(ASSET_ID, "LRT");
rc.listFeed(ASSET_ID, chainId, feed, 8);                       // Chainlink-format feed
rc.listVenue(ASSET_ID, chainId, poolManager, poolId,
             assetIsToken0, decimals0, decimals1, minLiquidity); // Uniswap v4 pool
rc.listGuardian(chainId, guardian);
rc.listComptroller(chainId, comptroller);                      // re-veto on early unpause`}
            />
            <Callout>
              Fund both sides: the reactive contract pays for reactions in REACT, each guardian pays for its callbacks in the chain&apos;s native token. A contract in debt stops receiving.
            </Callout>

            <H2 id="run-locally">Run it yourself</H2>
            <Code
              lang="bash"
              code={`git clone https://github.com/AustinChris1/gainsay && cd gainsay
git submodule update --init
git -C lib/v4-core submodule update --init lib/solmate
forge test                       # 22 tests, every incident replayed

cd ops && pnpm install           # live replays from the command line
npx tsx src/cli.ts wrseth        # also: resolv, cbeth, wick, rearm, latency 20

cd ../web && pnpm install && pnpm dev   # this site`}
            />

            <H2 id="contracts">Deployed contracts</H2>
            <Table
              head={["Contract", "Chain", "Address"]}
              rows={(
                [
                  ["GainsayReactive", LASNA, dep.lasna.reactive],
                  ["GainsayGuardian", BASE, dep.base.guardian],
                  ["GainsayGuardian", UNI, dep.unichain.guardian],
                  ["Comptroller", BASE, dep.base.comptroller],
                  ["Comptroller", UNI, dep.unichain.comptroller],
                  ["LRT price feed", BASE, dep.base.feedLRT],
                  ["Uniswap v4 PoolManager", BASE, dep.base.poolManager],
                  ["Uniswap v4 PoolManager", UNI, dep.unichain.poolManager],
                ] as [string, number, string][]
              ).map(([n, c, a]) => [
                n,
                chainMeta[c as keyof typeof chainMeta].name,
                <a key={a} href={addrUrl(c, a)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline decoration-line-strong hover:decoration-paper">
                  {a} <ArrowUpRight size={11} aria-hidden />
                </a>,
              ])}
            />
            <P>The reactive contract and both guardians are source-verified on Sourcify.</P>

            <H2 id="parameters">Parameters</H2>
            <Table
              head={["Parameter", "Value", "Meaning"]}
              rows={[
                [<C key="1">grossRatioWad</C>, `${PARAMS.grossRatio}x`, "Distance from the oracle at which one pool is enough"],
                [<C key="2">pegBps</C>, `${PARAMS.pegBps} (${PARAMS.pegBps / 100}%)`, "Distance every pool must agree on for the peg rule"],
                [<C key="3">minPegVenues</C>, String(PARAMS.minPegVenues), "Pools needed for the peg rule"],
                [<C key="4">maxVenueAge</C>, "1 hour", "A pool older than this is ignored"],
                [<C key="5">minLiquidity</C>, "4e15 (LRT), 2e17 (YUSD)", "In-range Uniswap liquidity a pool needs to vote; raw L, not dollars"],
                [<C key="6">callbackGasLimit</C>, "900,000", "Gas for each guardian callback"],
              ]}
            />
            <P>
              The owner can change the first five with <C>setParams</C>.
            </P>

            <H2 id="events">Events</H2>
            <Code
              lang="solidity"
              code={`// GainsayReactive (Lasna)
event Checked(uint8 indexed assetId, uint8 indexed verdict, uint8 rule, uint256 oracleWad,
              uint256 minMarketWad, uint256 maxMarketWad, uint256 freshVenues, bool fired,
              uint256 originChainId, uint256 originTxHash);
event VetoRequested(uint8 indexed assetId, uint8 indexed verdict, uint8 rule,
                    uint256 indexed destinationChainId, address guardian,
                    uint256 originChainId, uint256 originTxHash);
event Rearmed(uint256 indexed chainId, address indexed comptroller, uint256 originTxHash);

// GainsayGuardian (each lending chain)
event Vetoed(uint8 indexed assetId, uint8 indexed verdict, uint8 rule, uint256 oracleWad,
             uint256 marketWad, uint256 indexed originChainId, uint256 originTxHash,
             uint256 vetoedAt);`}
            />
            <P>
              <C>verdict</C>: 0 none, 1 oracle above market, 2 oracle below market. <C>rule</C>: 0 none, 1 gross, 2 peg. <C>originTxHash</C> ties every step back to the transaction that
              started it.
            </P>

            <H2 id="performance">Measured latency</H2>
            <Table
              head={["Destination", "p50", "p90", "max", "p50 wall clock"]}
              rows={[
                ["Base Sepolia", `+${b.p50s}s`, `+${b.p90s}s`, `+${b.maxs}s`, `${(b.p50ms / 1000).toFixed(1)}s`],
                ["Unichain Sepolia", `+${u.p50s}s`, `+${u.p90s}s`, `+${u.maxs}s`, `${(u.p50ms / 1000).toFixed(1)}s`],
              ]}
            />
            <P>
              {report.loops} full loops, block timestamps, destination minus origin. In {moonwell.elevenPlus} of {moonwell.loops}, 11 or 12 of Moonwell&apos;s 12 exploit borrows would have
              reverted. The maximum is one Lasna stall, kept in the data.
            </P>

            <H2 id="limits">Limits</H2>
            <ul className="mt-4 max-w-[70ch] list-disc space-y-2 pl-5 text-paper/80">
              <li>It cannot stop a transaction that lands before its own loop completes.</li>
              <li>It does not catch the oracle and the pools being moved together.</li>
              <li>The liquidity floor is Uniswap&apos;s raw L; a concentrated position can clear it cheaply and cause a pause (never a loss of funds).</li>
              <li>Compound v2 pauses are broad: borrowing per market, liquidations for the whole protocol.</li>
              <li>Testnet only, unaudited. The price feed is a stand-in posted by the operator with Chainlink&apos;s event format.</li>
            </ul>

            <H2 id="faq">FAQ</H2>
            {[
              ["Why Reactive Network and not a keeper bot?", "A bot on Base can't hear Unichain, and its key becomes the attack surface. The reactive contract hears both chains and acts without anyone holding a key."],
              ["Does it move anyone's funds?", "No. It only calls pause functions. Repaying and redeeming always stay open."],
              ["Can it be turned off by an attacker?", "Only the comptroller admin can unpause, and an early unpause triggers a fresh judgment."],
              ["Why does the first replay after a quiet hour take longer?", "Pools older than an hour don't count. On testnet nobody trades them, so the console refreshes them first."],
              ["Do I need a wallet to use the site?", "No. A wallet is only for the optional check against a paused market from your own address."],
            ].map(([q, a]) => (
              <details key={q} className="group mt-3 rounded-xl border border-line bg-ink-2 px-4 py-3 first-of-type:mt-6">
                <summary className="cursor-pointer list-none font-medium">{q}</summary>
                <p className="mt-2 text-sm text-muted">{a}</p>
              </details>
            ))}

            <div className="mt-14 flex flex-wrap gap-3 border-t border-line pt-8">
              <Link href="/live" className="inline-flex h-11 items-center rounded-full bg-veto px-5 font-medium text-ink">
                Open the live console
              </Link>
              <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-strong px-5 text-paper hover:border-paper">
                Source on GitHub <ArrowUpRight size={15} aria-hidden />
              </a>
            </div>
          </div>
        </main>

        <aside className="hidden xl:block">
          <div className="sticky top-24">
            <OnThisPage items={TOC} />
          </div>
        </aside>
      </div>
    </>
  );
}
