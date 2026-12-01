import "server-only";
import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  encodePacked,
  keccak256,
  maxUint256,
  parseUnits,
  type Abi,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { comptrollerAbi, cTokenAbi, poolManagerAbi, priceFeedAbi, reactiveAbi, swapRouterAbi } from "../abi";
import { BASE, HONEST, LASNA, LRT, UNI, YUSD, chainDep, dep, type ScenarioId } from "../config";
import { priceFromSqrt, sqrtFromPrice } from "../price";
import { blockTs, pub, wallet } from "./clients";

type ChainId = typeof BASE | typeof UNI;
type PoolInfo = (typeof chainDep)[ChainId]["lrtPool"];
const WAD = 10n ** 18n;
const POOLS_SLOT = `0x${6n.toString(16).padStart(64, "0")}` as Hex;

export type SentTx = { chainId: number; hash: Hash; blockTimestamp: number; reverted: boolean; label: string; reason?: string };

async function send(
  chainId: number,
  label: string,
  call: { to: Address; abi: Abi; functionName: string; args?: readonly unknown[]; gas?: bigint },
): Promise<SentTx> {
  const w = wallet(chainId);
  const data = encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args ?? [] });
  // Lasna rejects a zero priority fee.
  const tip = chainId === LASNA ? { maxPriorityFeePerGas: 1_000_000_000n } : {};
  const hash = await w.sendTransaction({ to: call.to, data, gas: call.gas, chain: w.chain, account: w.account, ...tip });
  const r = await pub(chainId).waitForTransactionReceipt({ hash, pollingInterval: 250, timeout: 60_000 });
  return { chainId, hash, label, reverted: r.status !== "success", blockTimestamp: await blockTs(chainId, r.blockNumber) };
}

/** Captures the revert reason by simulation, then sends anyway with fixed gas so the revert is on-chain. */
async function sendExpectingRevert(
  chainId: number,
  label: string,
  call: { to: Address; abi: Abi; functionName: string; args?: readonly unknown[] },
): Promise<SentTx> {
  let reason: string | undefined;
  try {
    await pub(chainId).simulateContract({ address: call.to, abi: call.abi, functionName: call.functionName, args: call.args ?? [], account: wallet(chainId).account });
  } catch (e) {
    if (e instanceof BaseError) {
      const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
      reason = r instanceof ContractFunctionRevertedError ? (r.reason ?? r.shortMessage) : e.shortMessage;
    } else reason = String(e);
  }
  const sent = await send(chainId, label, { ...call, gas: 1_500_000n });
  return { ...sent, reason };
}

// ---------------------------------------------------------------- pools and feeds

async function poolSqrt(chainId: ChainId, pool: PoolInfo): Promise<bigint> {
  const slot = keccak256(encodePacked(["bytes32", "bytes32"], [pool.id as Hex, POOLS_SLOT]));
  const word = await pub(chainId).readContract({
    address: chainDep[chainId].poolManager as Address,
    abi: poolManagerAbi,
    functionName: "extsload",
    args: [slot],
  });
  return BigInt(word) & ((1n << 160n) - 1n);
}

async function poolPrice(chainId: ChainId, pool: PoolInfo) {
  return priceFromSqrt(await poolSqrt(chainId, pool), pool.assetIsToken0, pool.decimals0, pool.decimals1);
}

async function swapTo(chainId: ChainId, pool: PoolInfo, targetWad: bigint, label: string) {
  const current = await poolSqrt(chainId, pool);
  const target = sqrtFromPrice(targetWad, pool.assetIsToken0, pool.decimals0, pool.decimals1);
  if (target === current) return null;
  return send(chainId, label, {
    to: chainDep[chainId].swapRouter as Address,
    abi: swapRouterAbi,
    functionName: "swap",
    args: [
      {
        currency0: pool.currency0 as Address,
        currency1: pool.currency1 as Address,
        fee: pool.fee,
        tickSpacing: pool.tickSpacing,
        hooks: "0x0000000000000000000000000000000000000000",
      },
      { zeroForOne: target < current, amountSpecified: -(maxUint256 >> 140n), sqrtPriceLimitX96: target },
      { takeClaims: false, settleUsingBurn: false },
      "0x",
    ],
    gas: 600_000n,
  });
}

const answer = (usd: number) => BigInt(Math.round(usd * 1e8));

async function postAnswer(chainId: ChainId, feed: Address, a: bigint, label: string) {
  return send(chainId, label, { to: feed, abi: priceFeedAbi, functionName: "postAnswer", args: [a] });
}

// ---------------------------------------------------------------- restore

const STALE_SECONDS = 30 * 60; // the contract ignores pools older than 1 hour

async function reactiveSaw(kind: "venue" | "feed", chainId: ChainId, target: Address, poolId?: Hex) {
  const c = pub(LASNA);
  const rc = dep.lasna.reactive as Address;
  const key =
    kind === "venue"
      ? await c.readContract({ address: rc, abi: reactiveAbi, functionName: "venueKey", args: [BigInt(chainId), target, poolId!] })
      : await c.readContract({ address: rc, abi: reactiveAbi, functionName: "feedKey", args: [BigInt(chainId), target] });
  const row =
    kind === "venue"
      ? await c.readContract({ address: rc, abi: reactiveAbi, functionName: "venues", args: [key] })
      : await c.readContract({ address: rc, abi: reactiveAbi, functionName: "feeds", args: [key] });
  const [priceWad, updatedAt] = kind === "venue" ? [row[8] as bigint, row[9] as bigint] : [row[5] as bigint, row[6] as bigint];
  const now = BigInt(Math.floor(Date.now() / 1000));
  return priceWad > 0n && now - updatedAt < BigInt(STALE_SECONDS);
}

/**
 * Testnet pools only trade when we trade them, and the contract ignores a pool older than an hour.
 * Before a replay, re-post any feed and nudge any pool the reactive contract has not seen recently.
 */
export async function freshen(): Promise<SentTx[]> {
  const sent: SentTx[] = [];
  const honest = { lrt: BigInt(HONEST.lrt) * WAD, yusd: (113n * WAD) / 100n };
  await Promise.all(
    ([BASE, UNI] as const).map(async (chainId) => {
      const d = chainDep[chainId];
      for (const [feed, usd, name] of [
        [d.feedLRT, HONEST.lrt, "LRT"],
        [d.feedYUSD, HONEST.yusd, "YUSD"],
      ] as const) {
        if (!(await reactiveSaw("feed", chainId, feed as Address))) sent.push(await postAnswer(chainId, feed as Address, answer(usd), `${name} feed heartbeat`));
      }
      for (const [pool, wad, name] of [
        [d.lrtPool, honest.lrt, "LRT"],
        [d.yusdPool, honest.yusd, "YUSD"],
      ] as const) {
        if (await reactiveSaw("venue", chainId, d.poolManager as Address, pool.id as Hex)) continue;
        const cur = await poolPrice(chainId, pool);
        const nudge = cur >= wad ? (wad * 999n) / 1000n : (wad * 1001n) / 1000n;
        const s = await swapTo(chainId, pool, nudge, `${name} pool fresh print`);
        if (s) sent.push(s);
      }
    }),
  );
  return sent;
}

/** Puts every feed and pool back at the honest price, unpauses as comptroller admin, and re-arms the latch. */
export async function restore(): Promise<SentTx[]> {
  const sent: SentTx[] = [];
  const push = (s: SentTx | null) => s && sent.push(s);
  const honest = { lrt: BigInt(HONEST.lrt) * WAD, yusd: (113n * WAD) / 100n };

  await Promise.all(
    ([BASE, UNI] as const).map(async (chainId) => {
      const d = chainDep[chainId];
      for (const [feed, usd, name] of [
        [d.feedLRT, HONEST.lrt, "LRT"],
        [d.feedYUSD, HONEST.yusd, "YUSD"],
      ] as const) {
        const cur = (await pub(chainId).readContract({ address: feed as Address, abi: priceFeedAbi, functionName: "latestAnswer" })) as bigint;
        const seen = await reactiveSaw("feed", chainId, feed as Address);
        if (cur !== answer(usd) || !seen) push(await postAnswer(chainId, feed as Address, answer(usd), `${name} feed back to $${usd}`));
      }
      for (const [pool, wad, name] of [
        [d.lrtPool, honest.lrt, "LRT"],
        [d.yusdPool, honest.yusd, "YUSD"],
      ] as const) {
        const cur = await poolPrice(chainId, pool);
        const off = cur > wad ? cur - wad : wad - cur;
        if (off * 1000n > wad) {
          push(await swapTo(chainId, pool, wad, `${name} pool back to market`));
        } else if (!(await reactiveSaw("venue", chainId, d.poolManager as Address, pool.id as Hex))) {
          const nudge = cur >= wad ? (wad * 999n) / 1000n : (wad * 1001n) / 1000n;
          push(await swapTo(chainId, pool, nudge, `${name} pool fresh print`));
        }
      }
      const c = d.comptroller as Address;
      const read = (fn: "mintGuardianPaused" | "borrowGuardianPaused", m: string) =>
        pub(chainId).readContract({ address: c, abi: comptrollerAbi, functionName: fn, args: [m as Address] }) as Promise<boolean>;
      for (const m of [d.cLRT, d.cYUSD, d.cUSDC]) {
        if (await read("mintGuardianPaused", m))
          push(await send(chainId, "admin unpauses mint", { to: c, abi: comptrollerAbi, functionName: "_setMintPaused", args: [m, false] }));
        if (await read("borrowGuardianPaused", m))
          push(await send(chainId, "admin unpauses borrow", { to: c, abi: comptrollerAbi, functionName: "_setBorrowPaused", args: [m, false] }));
      }
      const seize = (await pub(chainId).readContract({ address: c, abi: comptrollerAbi, functionName: "seizeGuardianPaused" })) as boolean;
      if (seize) push(await send(chainId, "admin unpauses seize", { to: c, abi: comptrollerAbi, functionName: "_setSeizePaused", args: [false] }));
    }),
  );

  const rc = dep.lasna.reactive as Address;
  for (const asset of [LRT, YUSD]) {
    const latched = await pub(LASNA).readContract({ address: rc, abi: reactiveAbi, functionName: "latched", args: [asset] });
    if (Number(latched) !== 0) push(await send(LASNA, `re-arm latch for asset ${asset}`, { to: rc, abi: reactiveAbi, functionName: "rearm", args: [asset] }));
  }
  return sent;
}

// ---------------------------------------------------------------- scenarios

// Moonwell forum post-mortem: 1 wrsETH reported as 1,649,934.60732 ETH.
const WRSETH_BAD_USD = HONEST.lrt * 1_649_934.60732;
// Moonwell MIP-X43: cbETH reported at about $1.12.
const CBETH_BAD_USD = 1.12;

/** Sends the origin transaction(s) of a replay. Resolv sends two: one pool alone must not fire. */
export async function trigger(s: ScenarioId): Promise<SentTx[]> {
  const b = chainDep[BASE];
  switch (s) {
    case "wrseth":
    case "rearm":
      return [await postAnswer(BASE, b.feedLRT as Address, answer(WRSETH_BAD_USD), "LRT feed prints 1,649,934x the market")];
    case "cbeth":
      return [await postAnswer(BASE, b.feedLRT as Address, answer(CBETH_BAD_USD), "LRT feed prints $1.12")];
    case "wick": {
      const t = await swapTo(BASE, b.yusdPool, (73n * WAD) / 100n, "YUSD pool on Base wicks to $0.73");
      return t ? [t] : [];
    }
    case "resolv": {
      const out: SentTx[] = [];
      const t1 = await swapTo(BASE, b.yusdPool, (63n * WAD) / 100n, "YUSD pool on Base dumps to $0.63");
      if (t1) out.push(t1);
      return out;
    }
  }
}

/** Second legs: Resolv's second pool dumps; in the re-arm replay the admin lifts the pause while the print is still bad. */
export async function secondLeg(s: ScenarioId): Promise<SentTx[]> {
  if (s === "resolv") {
    const t = await swapTo(UNI, chainDep[UNI].yusdPool, (63n * WAD) / 100n, "YUSD pool on Unichain dumps to $0.63");
    return t ? [t] : [];
  }
  if (s === "rearm") {
    const c = chainDep[BASE];
    return [
      await send(BASE, "Admin unpauses USDC borrowing on Base", {
        to: c.comptroller as Address,
        abi: comptrollerAbi,
        functionName: "_setBorrowPaused",
        args: [c.cUSDC as Address, false],
      }),
    ];
  }
  return [];
}

/** Long-standing borrower created by the ops cbETH replay: 10 LRT collateral, 15,000 USDC debt on Base Sepolia. */
const CBETH_BORROWER: Address = "0xAd9f581d3FD014dEabb595BF7025c3131aC0A40f";

/** The attacker's moves after the veto. Every one but the wick's is expected to revert on-chain. */
export async function attack(s: ScenarioId): Promise<SentTx[]> {
  const b = chainDep[BASE];
  const u = chainDep[UNI];
  const out: SentTx[] = [];
  const go = async (chainId: number, label: string, to: string, fn: string, args: readonly unknown[]) =>
    out.push(await sendExpectingRevert(chainId, label, { to: to as Address, abi: cTokenAbi, functionName: fn, args }));
  switch (s) {
    case "wrseth":
      await Promise.all([
        (async () => {
          await go(BASE, "Post 0.00065 LRT as collateral", b.cLRT, "mint", [parseUnits("0.00065", 18)]);
          await go(BASE, "Borrow 100,000 USDC against LRT", b.cUSDC, "borrow", [parseUnits("100000", 6)]);
        })(),
        go(UNI, "Borrow 100,000 USDC against LRT", u.cUSDC, "borrow", [parseUnits("100000", 6)]),
      ]);
      break;
    case "resolv":
      await Promise.all([
        go(BASE, "Post 100,000 YUSD bought at $0.63", b.cYUSD, "mint", [parseUnits("100000", 18)]),
        go(UNI, "Borrow 50,000 USDC", u.cUSDC, "borrow", [parseUnits("50000", 6)]),
      ]);
      break;
    case "cbeth":
      await go(BASE, "Liquidate 10 USDC of a loan to seize LRT at $1.12", b.cUSDC, "liquidateBorrow", [CBETH_BORROWER, parseUnits("10", 6), b.cLRT]);
      await go(BASE, "Borrow 5 LRT priced at $1.12", b.cLRT, "borrow", [parseUnits("5", 18)]);
      break;
    case "wick":
      await go(BASE, "An ordinary 10 USDC borrow", b.cUSDC, "borrow", [parseUnits("10", 6)]);
      break;
    case "rearm":
      await go(BASE, "Borrow 100,000 USDC right after the unpause", b.cUSDC, "borrow", [parseUnits("100000", 6)]);
      break;
  }
  return out.sort((x, y) => x.chainId - y.chainId);
}
