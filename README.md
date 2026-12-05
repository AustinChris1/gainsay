<p align="center">
  <img src="web/src/app/icon.svg" width="88" alt="Gainsay mark: one price splits into two readings and a bar comes down where they part">
</p>

<h1 align="center">Gainsay</h1>

<p align="center">
  <b>When the market gainsays the oracle, borrowing stops.</b><br>
  A cross-chain oracle veto built on Reactive Network.
</p>

<p align="center">
  <a href="https://gainsay-three.vercel.app"><img alt="Live site" src="https://img.shields.io/badge/live-gainsay--three.vercel.app-FF6B42?style=flat-square"></a>
  <a href="https://youtu.be/QukWYo89Ji8"><img alt="Demo video" src="https://img.shields.io/badge/demo-video-red?style=flat-square&logo=youtube&logoColor=white"></a>
  <a href="https://gainsay-three.vercel.app/docs"><img alt="Docs" src="https://img.shields.io/badge/docs-read-0E1116?style=flat-square"></a>
  <img alt="Track" src="https://img.shields.io/badge/track-Every%20Second%20Counts-6E56CF?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/foundry%20tests-22%20passing-2ea44f?style=flat-square">
  <img alt="Sourcify" src="https://img.shields.io/badge/sourcify-exact%20match-2ea44f?style=flat-square">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://gainsay-three.vercel.app"><b>Website</b></a> ·
  <a href="https://gainsay-three.vercel.app/live"><b>Live console</b></a> ·
  <a href="https://gainsay-three.vercel.app/docs"><b>Docs</b></a> ·
  <a href="https://youtu.be/QukWYo89Ji8"><b>Demo video</b></a> ·
  <a href="LATENCY.md"><b>Latency report</b></a>
</p>

<p align="center">
  <a href="https://gainsay-three.vercel.app"><img src="https://gainsay-three.vercel.app/opengraph-image" width="760" alt="Gainsay: when the market gainsays the oracle, borrowing stops"></a>
</p>

---

Gainsay is a Reactive Network contract that watches a lending market's price feed **and** the live Uniswap v4 pools for the same asset on Base Sepolia and Unichain Sepolia. When the feed and the pools disagree, one `react()` on Reactive Lasna asks a pause guardian on **both** chains to stop the actions that profit from the disagreement.

No keeper. No off-chain key. No governance vote to wait for.

<table>
  <tr>
    <td align="center"><h3>+1 s</h3>median pause on Base Sepolia<br>after the bad print</td>
    <td align="center"><h3>+2 s</h3>median pause on Unichain Sepolia</td>
    <td align="center"><h3>41</h3>full loops measured<br>on live testnets</td>
    <td align="center"><h3>40 / 41</h3>loops that would have stopped<br>11+ of Moonwell's 12 exploit borrows</td>
  </tr>
</table>

## Contents

- [Watch the demo](#watch-the-demo)
- [For judges](#for-judges)
- [The problem](#the-problem)
- [How it works](#how-it-works)
- [Try it yourself](#try-it-yourself)
- [Proof](#proof)
- [Deployed contracts](#deployed-contracts)
- [What it does not do](#what-it-does-not-do)
- [Run it locally](#run-it-locally)
- [Repository layout](#repository-layout)
- [License](#license)

## Watch the demo

<p align="center">
  <a href="https://youtu.be/QukWYo89Ji8"><img src="https://img.youtube.com/vi/QukWYo89Ji8/maxresdefault.jpg" width="640" alt="Gainsay demo video"></a>
  <br><sub>Under three minutes: a real exploit replayed, vetoed on two chains, and the attack reverting.</sub>
</p>

## For judges

| Criterion | Where it is answered |
|---|---|
| **Execution** | [Full loop with hashes](#proof): origin print on Base → `react()` on Lasna → guardian callbacks on Base **and** Unichain. Or press **Run it on-chain** in the [live console](https://gainsay-three.vercel.app/live) and watch a fresh loop land. |
| **Integration** | The decision is made on-chain in [`judge()`](src/reactive/GainsayReactive.sol). The reactive contract subscribes to 5 event types (price feed, pool swaps and initializations, both comptroller pause events) on 2 chains, keeps per-pool freshness and liquidity state, applies two rules, calls back to 2 chains, and re-vetoes when an admin unpauses too early. |
| **Usefulness** | Three real oracle losses (Moonwell wrsETH $3.7M, Moonwell cbETH $1.78M, Resolv over $10M) replayed live. [Mapped onto Moonwell's 12 exploit borrows](#latency), 11 or 12 revert in 40 of 41 loops. |
| **Craft** | 22 Foundry tests against real Compound v2, contracts verified on Sourcify, [docs](https://gainsay-three.vercel.app/docs), [`LATENCY.md`](LATENCY.md) with the slow loop left in, and an honest [limits section](#what-it-does-not-do). |

## The problem

Lending protocols trust a single price feed. That fails in two opposite directions, and it has already cost real money:

| Incident | Oracle said | Market said | What happened |
|---|---|---|---|
| **Moonwell wrsETH**, Base, 4 Nov 2025 | 1 wrsETH = 1,649,934.6 ETH | about 1 ETH | First borrow 2 s after the bad print, 12 borrows, **$3.7M bad debt** ([post-mortem](https://forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017)) |
| **Moonwell cbETH**, Base, 15 Feb 2026 | about $1.12 | about $2,200 | 1,096.317 cbETH seized by liquidators, **$1,779,044 bad debt**; the fix waited on a governance vote and a timelock ([The Block](https://www.theblock.co/post/390302/defi-lending-protocol-moonwell-hit-with-1-8-million-bad-debt-after-oracle-misconfiguration), [Decrypt](https://decrypt.co/358374/oracle-error-leaves-defi-lender-moonwell-1-8-million-bad-debt)) |
| **Resolv wstUSR**, 22 Mar 2026 | $1.13 | about $0.63 | Borrowed against at the oracle price; Fluid reported over $10M of bad debt in a day (as reported by [BlockBeats / The Defiant](https://en.theblockbeats.news/news/61670)) |
| **USDe on Binance**, 10 Oct 2025 | $1.00 (Aave hardcode) | $0.65 on one venue | Here the hardcode helped ([Ethena analysis](https://gov.ethenafoundation.com/t/usde-analysis-during-the-oct-10th-11th-volatility-event/706)) |

A hardcode protects borrowers from a wick and hands lenders' money to anyone who notices a real depeg. Every exploit above started within seconds, far faster than a human or a vote can respond.

**Gainsay keeps the oracle and lets the live market veto it.**

## How it works

```mermaid
flowchart LR
  subgraph Origin["Origin events"]
    F["Price feed<br/>AnswerUpdated<br/><i>Base Sepolia</i>"]
    PB["Uniswap v4 pool<br/>Swap<br/><i>Base Sepolia</i>"]
    PU["Uniswap v4 pool<br/>Swap<br/><i>Unichain Sepolia</i>"]
    AP["Comptroller<br/>ActionPaused<br/><i>both chains</i>"]
  end
  subgraph Lasna["Reactive Lasna"]
    R["GainsayReactive.react()<br/>judge(): gross · peg · none<br/>emits Checked every time"]
  end
  subgraph Dest["Callbacks"]
    GB["GainsayGuardian.veto()<br/><i>Base Sepolia</i>"]
    GU["GainsayGuardian.veto()<br/><i>Unichain Sepolia</i>"]
  end
  F --> R
  PB --> R
  PU --> R
  AP --> R
  R -- "fires" --> GB
  R -- "fires" --> GU
  GB --> CB["Compound v2 Comptroller<br/>pause mint / borrow / seize"]
  GU --> CU["Compound v2 Comptroller<br/>pause mint / borrow / seize"]
```

### 1. Watch

The reactive contract subscribes to the lending market's price feed and to the live Uniswap v4 pools for the same asset on both chains. It also watches each comptroller's own pause events.

### 2. Judge

Every event runs [`judge()`](src/reactive/GainsayReactive.sol) against the pools that are still **fresh**: a pool counts only if it traded in the last hour **and** its last `Swap` reported at least `minLiquidity` in range, so one thin pool cannot vote.

| Rule | Fires when | Shape it catches |
|---|---|---|
| **Gross** | any one fresh pool is **10x or more** away from the oracle | an oracle malfunction (wrsETH, cbETH) |
| **Peg** | **every** fresh pool, at least 2, is **3% or more** away | a depeg (Resolv). One pool moving alone is treated as a wick |

Every evaluation emits `Checked`, including the ones that decide to do nothing, so a "no veto" decision is still an on-chain record.

### 3. Veto

One reaction sends a callback to [`GainsayGuardian`](src/guard/GainsayGuardian.sol) on **both** chains. The guardian is the comptroller's `pauseGuardian` and uses Compound v2's own levers:

| Oracle vs market | Paused | Why |
|---|---|---|
| **Oracle above market** | mint of that asset's market, borrow on every borrowable market | cheap collateral can't be posted, posted collateral can't be borrowed against |
| **Oracle below market** | seize (Compound v2's one global liquidation lever), borrow of that asset | liquidators can't take collateral at the wrong price, the asset can't be borrowed cheaply |

Repay and redeem always stay open.

### 4. Re-veto

Only the comptroller admin can unpause. If the admin unpauses while the price is still wrong, the unpause event itself reaches the reactive contract, which clears its latch, judges again in the same reaction and pauses again.

## Try it yourself

The [live console](https://gainsay-three.vercel.app/live) runs real replays on public testnets. **No wallet is needed.**

1. Open the console. The status should read **Markets at rest**.
2. Under **Replay an incident**, pick **Moonwell wrsETH**, **Resolv wstUSR**, **Moonwell cbETH** or **Single-venue wick**.
3. Press **Run it on-chain**. The bad print goes out on Base Sepolia, and the console traces Lasna's `react()` and both guardian callbacks, with explorer links and latency for each hop.
4. The attacker then tries anyway, and the attacker's transactions revert with `mint is paused`, `borrow is paused` or `seize is paused`. (In the wick scenario there is no veto, and an ordinary borrow goes through.)
5. Press **Reset markets** to restore honest prices and unpause.

One replay runs at a time, and only the visitor who started it can reset it early. After 90 s with no new evaluation, anyone can reset or run.

**Optional:** connect a wallet under **Your wallet** and try a paused market yourself to see it reject you.

## Proof

All transactions are on public testnets. Full records are in [`deployments/runs/`](deployments/runs).

**wrsETH replay:** bad print on Base → Lasna judges (overvalued, gross) → both guardians pause → the attacker's four transactions revert.

| Step | Transaction |
|---|---|
| Origin: bad print on the Base Sepolia feed | [0x96d4e802…](https://sepolia.basescan.org/tx/0x96d4e8022850148be37ec511ba3ff2db8517d44e3456aee003cbcb78e7e3763e) |
| Lasna `react()` | [0x730c53e3…](https://lasna.reactscan.net/tx/0x730c53e3536044e9bba2a9bfc339f62000afd4786292c84f293aa8be75abaa07) |
| Base guardian veto | [0x5201a159…](https://sepolia.basescan.org/tx/0x5201a159731e7ee98cf189d8f106e647d670fa18402e2fed0404afd6b9a9017e) |
| Unichain guardian veto | [0xd9205d38…](https://sepolia.uniscan.xyz/tx/0xd9205d38e643cad3e81096ddbf7ada64b935c3468bb69a5eb164e685a529350a) |

**Admin unpauses too early:** the unpause itself triggers a new judgment and a second veto.

| Step | Transaction |
|---|---|
| Lasna re-judges on the unpause | [0xad966bfc…](https://lasna.reactscan.net/tx/0xad966bfc9c31983332119f18869c20f2d94b75bdf4ed719a5a3431253fa69eeb) |
| Base guardian re-vetoes | [0x24a54bb2…](https://sepolia.basescan.org/tx/0x24a54bb27b4993acffc0c7e30f8b48253d90acfa357e872c4a64eda7ee3d6c7f) |
| Unichain guardian re-vetoes | [0xf0b9390a…](https://sepolia.uniscan.xyz/tx/0xf0b9390a541ee5792f32cfee99d1fdae855934ceb86ea96ac72a51da3a9960a3) |

**Resolv, cbETH and the single-pool wick** are in the same folder:
- **Resolv:** the first pool produces a `Checked` with no veto, and the second pool fires the peg rule.
- **cbETH:** the liquidation reverts with `seize is paused`.
- **Wick:** produces a `Checked` with no veto, and an ordinary borrow goes through.

### Latency

41 full loops measured on live testnets (v1 and v2, same loop path), using block timestamps, destination minus origin. Method and raw data: [`LATENCY.md`](LATENCY.md), [`deployments/report.json`](deployments/report.json).

| Destination | p50 | p90 | max | p50 wall clock |
|---|---|---|---|---|
| Base Sepolia | **+1 s** | +2 s | +29 s | 2.1 s |
| Unichain Sepolia | **+2 s** | +3 s | +33 s | 3.6 s |

One loop stalled on Lasna for about 29 s. It is in the numbers, not filtered out.

**Mapped onto Moonwell** (12 exploit borrows from +2 s to +28 s after the print): in **40 of 41** loops, 11 or 12 borrows would have reverted. When the loop takes +2 s, the first and largest line (1,206,000 cbXRP) lands in the same second and gets through; in the stalled loop, none would have been stopped. That is a count of transactions, not a share of the $3.7M.

## Deployed contracts

| Contract | Chain | Address |
|---|---|---|
| **GainsayReactive** | Reactive Lasna (5318007) | [`0x5d92B50F8a27307C35Bfd5BCF4A62D618cF33e58`](https://lasna.reactscan.net/address/0x5d92B50F8a27307C35Bfd5BCF4A62D618cF33e58) |
| **GainsayGuardian** | Base Sepolia (84532) | [`0x5B4e01401F4edf0bEcECd519Bc58F920550813b8`](https://sepolia.basescan.org/address/0x5B4e01401F4edf0bEcECd519Bc58F920550813b8) |
| **GainsayGuardian** | Unichain Sepolia (1301) | [`0x6aD726Cd69f166e9a15cbaA75a4aB0cb3E4Cd571`](https://sepolia.uniscan.xyz/address/0x6aD726Cd69f166e9a15cbaA75a4aB0cb3E4Cd571) |
| Compound v2 Comptroller | Base Sepolia | [`0x9243c9211d78FAAf3B99AE8b702E5F5D9F6674c3`](https://sepolia.basescan.org/address/0x9243c9211d78FAAf3B99AE8b702E5F5D9F6674c3) |
| Compound v2 Comptroller | Unichain Sepolia | [`0x145B512DBcC61b69225fa4dB492ACe624004a89c`](https://sepolia.uniscan.xyz/address/0x145B512DBcC61b69225fa4dB492ACe624004a89c) |
| LRT price feed | Base Sepolia | [`0x7423b08DB54be24d0F8e811181A161F951d27119`](https://sepolia.basescan.org/address/0x7423b08DB54be24d0F8e811181A161F951d27119) |
| Uniswap v4 PoolManager (canonical) | Base Sepolia | `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408` |
| Uniswap v4 PoolManager (canonical) | Unichain Sepolia | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` |

GainsayReactive and both GainsayGuardians are source-verified on [Sourcify](https://sourcify.dev) (exact match). Every address is in [`deployments/`](deployments).

> [!NOTE]
> The same deployer at the same nonce produces the same address on different chains, so a few addresses repeat across chains (for example, Base's cUSDC and the Lasna reactive contract). They are different contracts. v1 addresses and runs are kept in [`deployments/v1`](deployments/v1).

## What it does not do

- **It cannot stop a transaction in the same block as the bad print**, or one that lands before its own loop completes.
- **The liquidity floor is not a dollar floor.** It reads Uniswap's in-range liquidity `L` from the last swap (here half of what was seeded: `4e15` for LRT, `2e17` for YUSD). A concentrated position near the current tick clears it cheaply, so a pushed pool can still cause a pause, though never a loss of funds.
- **It does not catch the oracle and the pools moving together.** Watching deep pools on two chains raises the cost of that attack; it does not remove it.
- **It pauses with the levers Compound v2 has:** per-market mint and borrow, and one global seize. An overpriced asset pauses borrowing on every market; an underpriced one pauses every liquidation until an admin lifts it. Protocols with per-collateral controls could narrow this.
- **The price feed is a stand-in.** Nobody runs a Chainlink feed for test tokens, so the operator posts it; it emits Chainlink's exact `AnswerUpdated` event. Tokens and markets are test deployments; the pools are on the canonical v4 PoolManagers.

> [!WARNING]
> Testnet only. Unaudited.

## Run it locally

**Requirements:** [Foundry](https://book.getfoundry.sh), Node.js 20+, pnpm.

```bash
# 1. Clone and fetch the dependencies in lib/ (git submodules)
git clone https://github.com/AustinChris1/gainsay && cd gainsay
git submodule update --init
git -C lib/v4-core submodule update --init lib/solmate

# 2. Contracts: 22 tests, each incident replayed against real Compound v2
forge test

# 3. Deploy (needs .env with PRIVATE_KEY and RPC URLs; see .env.example)
bash bin/deploy.sh

# 4. Live replays and latency
cd ops && pnpm install
npx tsx src/cli.ts wrseth                 # also: resolv, cbeth, wick, rearm, status
npx tsx src/cli.ts latency 20 && npx tsx src/cli.ts report
npx tsx src/cli.ts fund-unichain 0.006    # faucet-free: Base Sepolia → Sepolia (Relay) → Unichain Sepolia (OP bridge)

# 5. Website and live console (OPERATOR_PRIVATE_KEY in web/.env.local enables the console)
cd ../web && pnpm install && pnpm dev
```

## Repository layout

| Path | What |
|---|---|
| [`src/reactive/GainsayReactive.sol`](src/reactive/GainsayReactive.sol) | The reactive contract (Lasna): subscriptions, freshness, rules, callbacks |
| [`src/guard/GainsayGuardian.sol`](src/guard/GainsayGuardian.sol) | Callback contract and Compound v2 pause guardian |
| [`src/shared/`](src/shared) | Price maths and verdict types shared by both |
| [`src/origin/`](src/origin), [`src/lending/`](src/lending) | Test price feed, test tokens and the oracle adapter for Compound v2 |
| [`test/`](test) | 22 Foundry tests: each incident replayed against real Compound v2 contracts, with and without the guard |
| [`script/`](script), [`bin/deploy.sh`](bin/deploy.sh) | Deployment |
| [`ops/`](ops) | CLI that runs the live replays, traces every loop and writes the latency report |
| [`deployments/`](deployments) | Addresses, run records and the latency data |
| [`web/`](web) | Next.js website, live console and docs (deployed on Vercel) |

**Built with:** Solidity 0.8 · Foundry · Reactive Network (`reactive-lib-omni`) · Uniswap v4 · Compound v2 · Next.js · Tailwind CSS · Motion · GSAP · viem · Vercel

## License

MIT ([LICENSE](LICENSE)) for the code written for Gainsay: `src/`, `test/`, `script/`, `bin/`, `ops/` and `web/`. Everything under `lib/` (Compound v2, Uniswap v4-core and its solmate dependency, reactive-lib-omni, forge-std) keeps its upstream license. Chain and protocol logos belong to their owners ([sources](web/public/logos/SOURCES.md)).

<p align="center"><sub>Built for the Reactive Omni Buildathon · Every Second Counts</sub></p>
