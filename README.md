# Gainsay

**When the market gainsays the oracle, borrowing stops.**

Gainsay is a Reactive Network contract that watches a lending market's price feed and the live Uniswap v4 pools for the same asset on Base Sepolia and Unichain Sepolia. When the feed and the pools disagree, one `react()` on Reactive Lasna asks a pause guardian on **both** chains to stop the actions that profit from the disagreement. No keeper, no off-chain key.

- **Live site:** https://gainsay-three.vercel.app (live console: https://gainsay-three.vercel.app/live, every button sends real testnet transactions; one replay at a time, and only the visitor who started a replay can continue or reset it before it goes quiet)
- **Track:** Every Second Counts (Base Sepolia, Unichain Sepolia, Reactive Lasna)
- **Demo video:** https://youtu.be/QukWYo89Ji8

### For judges: where each criterion is answered

| Criterion | Where to look |
|---|---|
| **Execution** | [Full loop with hashes](#proof): origin print on Base → `react()` on Lasna → guardian callbacks on Base **and** Unichain. Or press *Run* in the [live console](https://gainsay-three.vercel.app/live) and watch a fresh loop land. |
| **Integration** | The decision is made on-chain in [`judge()`](src/reactive/GainsayReactive.sol): the reactive contract subscribes to 5 event types (price feed, pool swaps and initializations, both comptroller pause events) on 2 chains, keeps per-pool freshness and liquidity state, applies two rules, calls back to 2 chains, and re-vetoes when an admin unpauses too early. |
| **Usefulness** | Three real oracle losses (Moonwell wrsETH $3.7M, Moonwell cbETH $1.78M, Resolv over $10M) replayed live; [mapped onto Moonwell's 12 exploit borrows](#proof), 11 or 12 revert in 40 of 41 loops. |
| **Craft** | 22 Foundry tests against real Compound v2, contracts verified on Sourcify, [docs](https://gainsay-three.vercel.app/docs), [`LATENCY.md`](LATENCY.md) with the slow loop left in, and an honest [limits section](#what-it-does-not-do). |

<p align="center"><img src="web/src/app/icon.svg" width="72" alt="Gainsay mark: one price splits into two readings and a bar comes down where they part"></p>

The mark: one price splits into two readings, and a bar comes down where they part.

## Why

Lending protocols hardcode or trust a single price feed. That fails in two opposite directions, and it has already cost real money:

| Incident | Oracle said | Market said | What happened |
|---|---|---|---|
| Moonwell wrsETH, Base, 4 Nov 2025 | 1 wrsETH = 1,649,934.6 ETH | about 1 ETH | First borrow 2 s after the bad print, 12 borrows, **$3.7M bad debt** ([post-mortem](https://forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017)) |
| Moonwell cbETH, Base, 15 Feb 2026 | about $1.12 | about $2,200 | 1,096.317 cbETH seized by liquidators, **$1,779,044 bad debt**; the fix waited on a governance vote and a timelock ([The Block](https://www.theblock.co/post/390302/defi-lending-protocol-moonwell-hit-with-1-8-million-bad-debt-after-oracle-misconfiguration), [Decrypt](https://decrypt.co/358374/oracle-error-leaves-defi-lender-moonwell-1-8-million-bad-debt)) |
| Resolv wstUSR, 22 Mar 2026 | $1.13 | about $0.63 | Borrowed against at the oracle price; Fluid reported over $10M of bad debt in a day (as reported by [BlockBeats / The Defiant](https://en.theblockbeats.news/news/61670)) |
| USDe on Binance, 10 Oct 2025 | $1.00 (Aave hardcode) | $0.65 on one venue | Here the hardcode helped ([Ethena analysis](https://gov.ethenafoundation.com/t/usde-analysis-during-the-oct-10th-11th-volatility-event/706)) |

A hardcode protects borrowers from a wick and hands lenders' money to anyone who notices a real depeg. Gainsay keeps the oracle and lets the live market veto it.

## How it works

```
Base Sepolia                     Reactive Lasna                         Base Sepolia + Unichain Sepolia
 PriceFeed.AnswerUpdated  ─┐                                       ┌─> GainsayGuardian.veto()  -> Comptroller._setBorrowPaused / _setMintPaused / _setSeizePaused
 v4 PoolManager.Swap      ─┼─>  GainsayReactive.react()           ─┤
Unichain Sepolia           │     judge(): gross | peg | none        └─> GainsayGuardian.veto()  -> same, on the other chain
 v4 PoolManager.Swap      ─┤     emit Checked (always)
 Comptroller.ActionPaused ─┘     requestCallbackV_1_0 x2 when it fires
```

**Two rules** ([`judge()`](src/reactive/GainsayReactive.sol)):

| Rule | Fires when | Shape it catches |
|---|---|---|
| Gross | any one fresh, deep pool is 10x or more away from the oracle | an oracle malfunction (wrsETH, cbETH) |
| Peg | every fresh pool, at least 2, is 3% or more away | a depeg (Resolv, xUSD); one pool alone is treated as a wick. The contract counts pools, not chains: this deployment lists one pool per chain, so here 2 means both chains |

A pool's price only counts if it traded in the last hour **and** its last `Swap` reported at least `minLiquidity` in range, so one thin pool cannot vote. `minLiquidity` is Uniswap's raw in-range liquidity `L` (here half of what was seeded: `4e15` for LRT, `2e17` for YUSD), not a dollar depth: liquidity concentrated around one tick can clear it with little capital.

**What gets paused** ([`GainsayGuardian`](src/guard/GainsayGuardian.sol), the comptroller's `pauseGuardian`):

| Oracle vs market | Paused | Why |
|---|---|---|
| Oracle above market | mint of that asset's market, borrow on every borrowable market | cheap collateral can't be posted, posted collateral can't be borrowed against |
| Oracle below market | seize (Compound v2's one global liquidation lever), borrow of that asset | liquidators can't take collateral at the wrong price, the asset can't be borrowed cheaply |

Repay and redeem always stay open. Only the comptroller admin can unpause, and **an unpause while the price is still wrong re-vetoes**: the reactive contract subscribes to each comptroller's `ActionPaused` events, clears its latch on an unpause and judges again in the same reaction.

Every evaluation emits `Checked`, including the ones that decide to do nothing, so a "no veto" decision is still an on-chain transaction.

## Proof

All transactions are on public testnets. Full records: [`deployments/runs/`](deployments/runs). Latency: [`LATENCY.md`](LATENCY.md).

**wrsETH replay (v2):** bad print on Base → Lasna judges (overvalued, gross) → both guardians pause → the attacker's four transactions revert.

| Step | Transaction |
|---|---|
| Origin: bad print on the Base Sepolia feed | [0x96d4e802…](https://sepolia.basescan.org/tx/0x96d4e8022850148be37ec511ba3ff2db8517d44e3456aee003cbcb78e7e3763e) |
| Lasna `react()` | [0x730c53e3…](https://lasna.reactscan.net/tx/0x730c53e3536044e9bba2a9bfc339f62000afd4786292c84f293aa8be75abaa07) |
| Base guardian veto | [0x5201a159…](https://sepolia.basescan.org/tx/0x5201a159731e7ee98cf189d8f106e647d670fa18402e2fed0404afd6b9a9017e) |
| Unichain guardian veto | [0xd9205d38…](https://sepolia.uniscan.xyz/tx/0xd9205d38e643cad3e81096ddbf7ada64b935c3468bb69a5eb164e685a529350a) |

**Admin unpauses too early (v2):** the unpause itself triggers a new judgment and a second veto.

| Step | Transaction |
|---|---|
| Lasna re-judges on the unpause | [0xad966bfc…](https://lasna.reactscan.net/tx/0xad966bfc9c31983332119f18869c20f2d94b75bdf4ed719a5a3431253fa69eeb) |
| Base guardian re-vetoes | [0x24a54bb2…](https://sepolia.basescan.org/tx/0x24a54bb27b4993acffc0c7e30f8b48253d90acfa357e872c4a64eda7ee3d6c7f) |
| Unichain guardian re-vetoes | [0xf0b9390a…](https://sepolia.uniscan.xyz/tx/0xf0b9390a541ee5792f32cfee99d1fdae855934ceb86ea96ac72a51da3a9960a3) |

**Resolv, cbETH and the single-venue wick** are in the same folder: Resolv's first pool produces a `Checked` with no veto and the second pool fires the peg rule; cbETH's liquidation reverts with `seize is paused`; the wick produces a `Checked` with no veto and an ordinary borrow goes through.

**Latency.** 41 full loops measured on live testnets (v1 and v2, same loop path), block timestamps, destination minus origin:

| Destination | p50 | p90 | max | p50 wall clock |
|---|---|---|---|---|
| Base Sepolia | +1 s | +2 s | +29 s | 2.1 s |
| Unichain Sepolia | +2 s | +3 s | +33 s | 3.6 s |

One loop stalled on Lasna for about 29 s; it is in the numbers, not filtered out. (A second, 13 s stall happened in a run that crashed before saving, so it has no record here.)

**Mapped onto Moonwell** (12 exploit borrows from +2 s to +28 s after the print): in 40 of 41 loops, 11 or 12 borrows would have reverted. When the loop takes +2 s, the first and largest line (1,206,000 cbXRP) lands in the same second and gets through; in the stalled loop, none would have been stopped. That is a count of transactions, not a share of the $3.7M.

Lasna's block clock can read about a second behind Base, so a Lasna timestamp may precede its origin. Latency is always destination minus origin.

## Deployed contracts (v2)

| Contract | Chain | Address |
|---|---|---|
| GainsayReactive | Reactive Lasna (5318007) | [`0x5d92B50F8a27307C35Bfd5BCF4A62D618cF33e58`](https://lasna.reactscan.net/address/0x5d92B50F8a27307C35Bfd5BCF4A62D618cF33e58) |
| GainsayGuardian | Base Sepolia (84532) | [`0x5B4e01401F4edf0bEcECd519Bc58F920550813b8`](https://sepolia.basescan.org/address/0x5B4e01401F4edf0bEcECd519Bc58F920550813b8) |
| GainsayGuardian | Unichain Sepolia (1301) | [`0x6aD726Cd69f166e9a15cbaA75a4aB0cb3E4Cd571`](https://sepolia.uniscan.xyz/address/0x6aD726Cd69f166e9a15cbaA75a4aB0cb3E4Cd571) |
| Compound v2 Comptroller | Base Sepolia | [`0x9243c9211d78FAAf3B99AE8b702E5F5D9F6674c3`](https://sepolia.basescan.org/address/0x9243c9211d78FAAf3B99AE8b702E5F5D9F6674c3) |
| Compound v2 Comptroller | Unichain Sepolia | [`0x145B512DBcC61b69225fa4dB492ACe624004a89c`](https://sepolia.uniscan.xyz/address/0x145B512DBcC61b69225fa4dB492ACe624004a89c) |
| LRT price feed | Base Sepolia | [`0x7423b08DB54be24d0F8e811181A161F951d27119`](https://sepolia.basescan.org/address/0x7423b08DB54be24d0F8e811181A161F951d27119) |
| Uniswap v4 PoolManager (canonical) | Base Sepolia | `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408` |
| Uniswap v4 PoolManager (canonical) | Unichain Sepolia | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` |

GainsayReactive and both GainsayGuardians are source-verified on [Sourcify](https://sourcify.dev) (exact match). Every address is in [`deployments/`](deployments). The same deployer at the same nonce produces the same address on different chains, so a few addresses repeat across chains (for example, Base's cUSDC and the Lasna reactive contract): they are different contracts. v1 addresses and runs are kept in [`deployments/v1`](deployments/v1).

## What it does not do

- **It cannot stop a transaction in the same block as the bad print**, or one that lands before its own loop completes.
- **The liquidity floor is not a dollar floor.** It reads Uniswap's in-range `L` from the last swap; a concentrated position near the current tick clears it cheaply, so a pushed pool can still cause a pause (never a loss of funds).
- **It does not catch the oracle and the pools moving together.** Watching deep pools on two chains raises the cost of that attack; it does not remove it.
- **It pauses with the levers Compound v2 has:** per-market mint and borrow, one global seize. An overpriced asset pauses borrowing on every market; an underpriced one pauses every liquidation until an admin lifts it. Protocols with per-collateral controls could narrow this.
- **The price feed is a stand-in.** Nobody runs a Chainlink feed for test tokens, so the operator posts it; it emits Chainlink's exact `AnswerUpdated` event. Tokens and markets are test deployments; the pools are on the canonical v4 PoolManagers. Testnet only, unaudited.

## License

MIT ([LICENSE](LICENSE)) for the code written for Gainsay: `src/`, `test/`, `script/`, `bin/`, `ops/` and `web/`. Everything under `lib/` (Compound v2, Uniswap v4-core and its solmate dependency, reactive-lib-omni, forge-std) keeps its upstream license. Chain and protocol logos belong to their owners ([sources](web/public/logos/SOURCES.md)).

## Repository

| Path | What |
|---|---|
| [`src/reactive/GainsayReactive.sol`](src/reactive/GainsayReactive.sol) | The reactive contract (Lasna) |
| [`src/guard/GainsayGuardian.sol`](src/guard/GainsayGuardian.sol) | Callback contract and Compound v2 pause guardian |
| [`test/`](test) | 22 Foundry tests: each incident replayed against real Compound v2 contracts, with and without the guard |
| [`script/`](script), [`bin/deploy.sh`](bin/deploy.sh) | Deployment |
| [`ops/`](ops) | CLI that runs the live replays, traces every loop and writes the latency report |
| [`web/`](web) | Next.js site and live console (Vercel) |

```bash
# clone, then fetch the dependencies in lib/ (git submodules)
git clone https://github.com/AustinChris1/gainsay && cd gainsay
git submodule update --init
git -C lib/v4-core submodule update --init lib/solmate

# contracts
forge test

# deploy (needs .env with PRIVATE_KEY, RPCs; see .env.example)
bash bin/deploy.sh

# live replays and latency (ops/)
cd ops && pnpm install
npx tsx src/cli.ts wrseth     # also: resolv, cbeth, wick, rearm, latency 20, report, status
npx tsx src/cli.ts fund-unichain 0.006   # faucet-free: Base Sepolia -> Sepolia (Relay) -> Unichain Sepolia (OP bridge)

# site (web/), OPERATOR_PRIVATE_KEY in web/.env.local enables the live console
cd web && pnpm install && pnpm dev
```
