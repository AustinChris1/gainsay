import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  encodePacked,
  keccak256,
  maxUint256,
  type Abi,
  type Address,
  type Hash,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { cTokenAbi, guardianAbi, poolManagerAbi, reactiveAbi, swapRouterAbi } from "./abi.js";
import { BASE, UNI, ROOT, explorer, lasna, lending, reactive, type Ctx, type PoolInfo } from "./config.js";

export const WAD = 10n ** 18n;
const Q96 = 2n ** 96n;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const now = () => Date.now();

export type Sent = {
  chainId: number;
  hash: Hash;
  receipt: TransactionReceipt;
  sentAt: number; // wall clock ms when submitted
  minedAt: number; // wall clock ms when the receipt was observed
  blockTimestamp: number; // seconds, on-chain
  reverted: boolean;
  revertReason?: string;
};

type Call = { to: Address; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint; gas?: bigint };

export async function send(ctx: Ctx, call: Call): Promise<Sent> {
  const data = encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args ?? [] });
  const sentAt = now();
  const hash = await ctx.wallet.sendTransaction({
    to: call.to,
    data,
    value: call.value ?? 0n,
    gas: call.gas,
    chain: ctx.chain,
    account: ctx.wallet.account!,
  });
  return confirm(ctx.pub, ctx.chain.id, hash, sentAt);
}

export async function sendValue(ctx: Ctx, to: Address, value: bigint): Promise<Sent> {
  const sentAt = now();
  const hash = await ctx.wallet.sendTransaction({ to, value, chain: ctx.chain, account: ctx.wallet.account! });
  return confirm(ctx.pub, ctx.chain.id, hash, sentAt);
}

/** Simulates first to capture the revert reason, then sends anyway with fixed gas so the revert is on-chain. */
export async function sendExpectingRevert(ctx: Ctx, call: Call): Promise<Sent> {
  let reason = "(no revert on simulation)";
  try {
    await ctx.pub.simulateContract({
      address: call.to,
      abi: call.abi,
      functionName: call.functionName,
      args: call.args ?? [],
      account: ctx.wallet.account!,
    });
  } catch (e) {
    reason = revertReason(e);
  }
  const sent = await send(ctx, { ...call, gas: call.gas ?? 1_500_000n });
  sent.revertReason = reason;
  return sent;
}

export function revertReason(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.reason ?? r.shortMessage;
    return e.shortMessage;
  }
  return String(e);
}

/** Block timestamp with retries: public RPCs are load-balanced, so a fresh block can be missing on another node. */
export async function blockTs(pub: PublicClient, blockNumber: bigint): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      return Number((await pub.getBlock({ blockNumber })).timestamp);
    } catch (e) {
      if (i >= 20) throw e;
      await sleep(300);
    }
  }
}

export async function confirm(pub: PublicClient, chainId: number, hash: Hash, sentAt: number): Promise<Sent> {
  const receipt = await pub.waitForTransactionReceipt({ hash, pollingInterval: 200, timeout: 120_000 });
  const minedAt = now();
  const ts = await blockTs(pub, receipt.blockNumber);
  return {
    chainId,
    hash,
    receipt,
    sentAt,
    minedAt,
    blockTimestamp: ts,
    reverted: receipt.status !== "success",
  };
}

export function link(chainId: number, hash: string) {
  return `${explorer[chainId] ?? ""}${hash}`;
}

// ---------------------------------------------------------------- prices

export function priceFromSqrt(sqrtP: bigint, assetIsToken0: boolean, d0: number, d1: number): bigint {
  const priceX128 = (sqrtP * sqrtP) >> 64n;
  if (priceX128 === 0n) return 0n;
  const Q128 = 2n ** 128n;
  return assetIsToken0
    ? (priceX128 * WAD * 10n ** BigInt(d0)) / (Q128 * 10n ** BigInt(d1))
    : (Q128 * WAD * 10n ** BigInt(d1)) / (priceX128 * 10n ** BigInt(d0));
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

export function sqrtFromPrice(priceWad: bigint, assetIsToken0: boolean, d0: number, d1: number): bigint {
  const raw = assetIsToken0
    ? (priceWad * 10n ** BigInt(d1) * 2n ** 192n) / (WAD * 10n ** BigInt(d0))
    : (WAD * 10n ** BigInt(d1) * 2n ** 192n) / (priceWad * 10n ** BigInt(d0));
  return isqrt(raw);
}

/** Reads slot0.sqrtPriceX96 straight from PoolManager storage (StateLibrary: pools mapping at slot 6). */
export async function poolSqrtPrice(ctx: Ctx, poolId: Hex): Promise<bigint> {
  const slot = keccak256(encodePacked(["bytes32", "bytes32"], [poolId, `0x${6n.toString(16).padStart(64, "0")}`]));
  const word = await ctx.pub.readContract({
    address: ctx.dep.poolManager,
    abi: poolManagerAbi,
    functionName: "extsload",
    args: [slot],
  });
  return BigInt(word) & ((1n << 160n) - 1n);
}

export async function poolPrice(ctx: Ctx, pool: PoolInfo): Promise<bigint> {
  return priceFromSqrt(await poolSqrtPrice(ctx, pool.id), pool.assetIsToken0, pool.decimals0, pool.decimals1);
}

/** Trades the pool until the asset reaches `targetWad` quote, using the price limit to stop exactly there. */
export async function swapTo(ctx: Ctx, pool: PoolInfo, targetWad: bigint): Promise<Sent> {
  const current = await poolSqrtPrice(ctx, pool.id);
  const target = sqrtFromPrice(targetWad, pool.assetIsToken0, pool.decimals0, pool.decimals1);
  const zeroForOne = target < current; // selling token0 pushes sqrtPrice down
  return send(ctx, {
    to: ctx.dep.swapRouter,
    abi: swapRouterAbi,
    functionName: "swap",
    args: [
      {
        currency0: pool.currency0,
        currency1: pool.currency1,
        fee: pool.fee,
        tickSpacing: pool.tickSpacing,
        hooks: "0x0000000000000000000000000000000000000000",
      },
      { zeroForOne, amountSpecified: -(maxUint256 >> 140n), sqrtPriceLimitX96: target },
      { takeClaims: false, settleUsingBurn: false },
      "0x",
    ],
    gas: 600_000n,
  });
}

export const usd = (wad: bigint, dp = 2) => {
  const s = (Number(wad) / 1e18).toLocaleString("en-US", { maximumFractionDigits: dp, minimumFractionDigits: 0 });
  return `$${s}`;
};

// ---------------------------------------------------------------- the loop

export type Hop = { chainId: number; hash: Hash; blockTimestamp: number; seenAt: number };
export type LoopTrace = {
  origin: Sent;
  checked?: Hop & { verdict: number; rule: number; fired: boolean; oracleWad: string; minMarketWad: string; maxMarketWad: string };
  vetoes: (Hop & { guardian: Address })[];
  onChainSeconds?: { [chainId: number]: number }; // dest block ts - origin block ts
  wallMs?: { [chainId: number]: number }; // seenAt - origin.minedAt
};

async function lasnaHead() {
  return reactive().pub.getBlockNumber();
}

/** Captures starting blocks before the origin tx so no log can be missed. */
export async function marks() {
  const [l, b, u] = await Promise.all([lasnaHead(), lending(BASE).pub.getBlockNumber(), lending(UNI).pub.getBlockNumber()]);
  return { lasna: l, [BASE]: b, [UNI]: u } as Record<string | number, bigint>;
}

export async function traceLoop(
  origin: Sent,
  from: Record<string | number, bigint>,
  opts: { expectFire: boolean; timeoutMs?: number },
): Promise<LoopTrace> {
  const timeout = opts.timeoutMs ?? 90_000;
  const trace: LoopTrace = { origin, vetoes: [] };
  const rc = reactive();
  const originId = BigInt(origin.hash);
  const deadline = now() + timeout;

  // 1. Lasna: the reactive transaction that evaluated this origin tx.
  let cursor = from.lasna;
  while (!trace.checked && now() < deadline) {
    const head = await rc.pub.getBlockNumber();
    if (head >= cursor) {
      const logs = await rc.pub.getContractEvents({
        address: rc.address,
        abi: reactiveAbi,
        eventName: "Checked",
        fromBlock: cursor,
        toBlock: head,
      });
      const hit = logs.find((l) => l.args.originTxHash === originId);
      if (hit) {
        const seenAt = now();
        trace.checked = {
          chainId: lasna.id,
          hash: hit.transactionHash!,
          blockTimestamp: await blockTs(rc.pub, hit.blockNumber!),
          seenAt,
          verdict: Number(hit.args.verdict),
          rule: Number(hit.args.rule),
          fired: hit.args.fired!,
          oracleWad: hit.args.oracleWad!.toString(),
          minMarketWad: hit.args.minMarketWad!.toString(),
          maxMarketWad: hit.args.maxMarketWad!.toString(),
        };
        break;
      }
      cursor = head + 1n;
    }
    await sleep(250);
  }
  if (!trace.checked) throw new Error(`no Checked on Lasna for ${origin.hash} within ${timeout}ms`);
  if (!trace.checked.fired) return trace;

  // 2. Both lending chains: the guardian callbacks.
  await Promise.all(
    [BASE, UNI].map(async (chainId) => {
      const ctx = lending(chainId as typeof BASE);
      let c = from[chainId];
      while (now() < deadline) {
        const head = await ctx.pub.getBlockNumber();
        if (head >= c) {
          const logs = await ctx.pub.getContractEvents({
            address: ctx.dep.guardian,
            abi: guardianAbi,
            eventName: "Vetoed",
            fromBlock: c,
            toBlock: head,
          });
          const hit = logs.find((l) => l.args.originTxHash === originId);
          if (hit) {
            const seenAt = now();
            trace.vetoes.push({ chainId, hash: hit.transactionHash!, blockTimestamp: await blockTs(ctx.pub, hit.blockNumber!), seenAt, guardian: ctx.dep.guardian });
            return;
          }
          c = head + 1n;
        }
        await sleep(250);
      }
    }),
  );

  trace.onChainSeconds = {};
  trace.wallMs = {};
  for (const v of trace.vetoes) {
    trace.onChainSeconds[v.chainId] = v.blockTimestamp - origin.blockTimestamp;
    trace.wallMs[v.chainId] = v.seenAt - origin.minedAt;
  }
  if (opts.expectFire && trace.vetoes.length < 2) {
    console.warn(`  ! only ${trace.vetoes.length}/2 guardian callbacks seen for ${origin.hash}`);
  }
  return trace;
}

export function printTrace(t: LoopTrace) {
  console.log(`  origin    ${link(t.origin.chainId, t.origin.hash)}`);
  if (t.checked) {
    console.log(
      `  reactive  ${link(lasna.id, t.checked.hash)}  verdict=${["NONE", "OVERVALUED", "UNDERVALUED"][t.checked.verdict]} rule=${["NONE", "GROSS", "PEG"][t.checked.rule]} fired=${t.checked.fired}`,
    );
  }
  for (const v of t.vetoes) {
    console.log(
      `  callback  ${link(v.chainId, v.hash)}  +${t.onChainSeconds?.[v.chainId]}s on-chain, ${t.wallMs?.[v.chainId]}ms wall`,
    );
  }
}

export function save(name: string, data: unknown) {
  const dir = resolve(ROOT, "deployments", "runs");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  console.log(`  saved ${file}`);
  return file;
}

export { cTokenAbi };
