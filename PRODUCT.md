# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 (App Router) in `web/`, Tailwind CSS, Framer Motion (`motion`), GSAP with ScrollTrigger, lucide-react, viem; pnpm; deployed on Vercel. Contracts in Foundry at the repo root; ops CLI in `ops/` (Node, viem).

## Users

- Primary: Reactive Omni Buildathon judges (the Reactive team, plus guest judges with Uniswap v4 and Cosmos/CometBFT backgrounds) evaluating an entry in a few minutes. They score Execution (reactive txs and callbacks on-chain), Integration (the reactive contract does real work), Usefulness, and Craft.
- Secondary: risk and security teams at Compound-v2-style lending protocols (e.g. Moonwell on Base) deciding whether to install a pause guardian like this.

## Product Purpose

Gainsay watches a lending market's price feed and the live Uniswap v4 pools for the same asset on Base Sepolia and Unichain Sepolia. When the feed and the market disagree, one reactive transaction on Reactive Lasna pauses only the action that profits from the disagreement, on every chain: oracle above market pauses new collateral and borrowing; oracle below market pauses liquidations and borrowing of that asset. Success: a bad print is contained within one to three seconds, with no keeper and no off-chain key.

## Positioning

Hardcoded or lagging oracles force protocols to choose between unfair liquidations on a wick and bad debt on a real depeg. Gainsay keeps the oracle and lets the live market veto only the profitable action, cross-chain, from one `react()`. It does not halt a bridge, pay insurance, or repay debt.

## Operating Context

- Contracts: `GainsayReactive` (Lasna), `GainsayGuardian` (Compound v2 pause guardian on each chain), `PriceFeed` (Chainlink-compatible testnet feed), Compound v2 markets, canonical Uniswap v4 PoolManager pools. Addresses in `deployments/*.json`.
- Two rules: GROSS (one fresh pool, oracle 10x or more off) and PEG (every fresh pool, at least two, 3% or more off). Every evaluation emits `Checked`, including do-nothing ones. Guardian pauses; only the comptroller admin unpauses.
- Judges view: the site, the README, explorer links, a demo video under three minutes.

## Capabilities and Constraints

- Public live console: any visitor may trigger a real replay that runs on-chain from a server-held testnet key; one run at a time; markets reset afterward. Testnet only.
- All data shown must be real on-chain data or recorded real runs. No mock data.
- The only stand-in is the price feed (operator-posted, Chainlink event ABI); pools, markets and the reactive loop are real.
- Cannot stop a transaction in the same block as the bad print. Does not catch an attack that moves the oracle and the pools together.

## Brand Commitments

- Name: Gainsay (to contradict, to deny the truth of). Line: "When the market gainsays the oracle, borrowing stops."
- Mark: "Diverge and stop": one price splits into two readings and a bar comes down where they part.
- Palette chosen with the mark: ink #0E1116, paper #F4F1EA, vermilion #E4572E (#FF6B42 on dark). Wordmark in Bricolage Grotesque.
- Writing: no em-dashes; one-line comments; no Claude attribution anywhere.

## Evidence on Hand

- Incidents (sourced): Moonwell wrsETH, Base, 4 Nov 2025 (bad print 05:44:55 UTC, first borrow +2s, 12 txs, $3.7M bad debt, forum post-mortem); Moonwell cbETH, Base, 15 Feb 2026 (oracle ~$1.12 vs ~$2,200, 1,096.317 cbETH seized, $1,779,044 bad debt, The Block/Decrypt); Resolv wstUSR, 22 Mar 2026 (oracle $1.13 vs ~$0.63, Fluid over $10M bad debt, BlockBeats/Pharos); Stream xUSD, Nov 2025 (~$285M mapped linked debt, Pharos/BlockEden); USDe on Binance, 10 Oct 2025 (hardcoding helped; Ethena governance analysis).
- Live runs with tx hashes: `deployments/runs/*.json`; latency: `deployments/report.json`, `LATENCY.md` (24 loops: Base Sepolia p50 1s / p95 2s, Unichain Sepolia p50 2s / p95 3s; 11 of 12 Moonwell borrows land after the pause).
- No users, customers, testimonials, audits or mainnet deployment exist. Never imply them.

## Product Principles

1. Proof over claims: every number links to a transaction or a source.
2. Pause only what profits from the error; never move funds.
3. Say the limits out loud (same-block tx, correlated manipulation).
4. One reaction, every chain.
