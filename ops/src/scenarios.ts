import { parseUnits, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

import { comptrollerAbi, cTokenAbi, erc20Abi, priceFeedAbi, reactiveAbi } from "./abi.js";
import { BASE, LRT, UNI, YUSD, clients, lending, reactive, type Ctx } from "./config.js";
import {
  WAD,
  link,
  marks,
  poolPrice,
  printTrace,
  save,
  send,
  sendExpectingRevert,
  sendValue,
  swapTo,
  traceLoop,
  usd,
  type LoopTrace,
  type Sent,
} from "./lib.js";

// Honest prices every scenario starts from.
const LRT_USD = 3_000n * WAD;
const YUSD_USD = 113n * WAD / 100n;
const feedAnswer = (wad: bigint) => wad / 10n ** 10n; // 18 -> 8 decimals

// Moonwell forum post-mortem, 4 Nov 2025: 1 wrsETH reported as 1,649,934.60732 ETH.
const WRSETH_BAD = (LRT_USD * 164_993_460_732n) / 100_000n;
// Moonwell MIP-X43, 15 Feb 2026: cbETH reported at ~$1.12.
const CBETH_BAD = 112n * WAD / 100n;
// Resolv, 22 Mar 2026: wstUSR marked at $1.13 by the oracle, ~$0.63 on the market.
const RESOLV_MARKET = 63n * WAD / 100n;

function chains() {
  return [lending(BASE), lending(UNI)] as const;
}

function attempt(label: string, s: Sent) {
  const verdict = s.reverted ? "REVERTED" : "SUCCEEDED";
  console.log(`  ${label}: ${verdict}${s.revertReason ? ` ("${s.revertReason}")` : ""}`);
  console.log(`    ${link(s.chainId, s.hash)}`);
  return { label, hash: s.hash, chainId: s.chainId, reverted: s.reverted, reason: s.revertReason };
}

// ---------------------------------------------------------------- one-off preparation

/** Lets the deployer borrow against what it supplied as lender, so "existing collateral" can be shown. */
export async function prepare() {
  for (const ctx of chains()) {
    const s = await send(ctx, {
      to: ctx.dep.comptroller,
      abi: comptrollerAbi,
      functionName: "enterMarkets",
      args: [[ctx.dep.cUSDC, ctx.dep.cLRT, ctx.dep.cYUSD]],
    });
    console.log(`  enterMarkets on ${ctx.chain.name}: ${link(ctx.chain.id, s.hash)}`);
  }
}

// ---------------------------------------------------------------- calm: honest prices, nothing paused

/** `heartbeat` re-posts an unchanged answer, as a Chainlink heartbeat does, so the reactive contract has seen it. */
async function setFeed(ctx: Ctx, feed: Address, wad: bigint, heartbeat = false) {
  const cur = (await ctx.pub.readContract({ address: feed, abi: priceFeedAbi, functionName: "latestAnswer" })) as bigint;
  if (cur === feedAnswer(wad) && !heartbeat) return;
  await send(ctx, { to: feed, abi: priceFeedAbi, functionName: "postAnswer", args: [feedAnswer(wad)] });
}

async function settlePool(ctx: Ctx, which: "lrtPool" | "yusdPool", wad: bigint, touch: boolean) {
  const pool = ctx.dep[which];
  const cur = await poolPrice(ctx, pool);
  const off = cur > wad ? cur - wad : wad - cur;
  if (off * 1000n > wad) {
    await swapTo(ctx, pool, wad);
  } else if (touch) {
    // A fresh print so the reactive contract's venue price isn't stale. Stays within 0.1%.
    await swapTo(ctx, pool, cur >= wad ? (wad * 999n) / 1000n : (wad * 1001n) / 1000n);
  }
}

async function unpauseAll(ctx: Ctx) {
  const c = ctx.dep.comptroller;
  const read = (fn: "mintGuardianPaused" | "borrowGuardianPaused", m: Address) =>
    ctx.pub.readContract({ address: c, abi: comptrollerAbi, functionName: fn, args: [m] }) as Promise<boolean>;
  for (const m of [ctx.dep.cLRT, ctx.dep.cYUSD, ctx.dep.cUSDC]) {
    if (await read("mintGuardianPaused", m))
      await send(ctx, { to: c, abi: comptrollerAbi, functionName: "_setMintPaused", args: [m, false] });
    if (await read("borrowGuardianPaused", m))
      await send(ctx, { to: c, abi: comptrollerAbi, functionName: "_setBorrowPaused", args: [m, false] });
  }
  const seize = (await ctx.pub.readContract({ address: c, abi: comptrollerAbi, functionName: "seizeGuardianPaused" })) as boolean;
  if (seize) await send(ctx, { to: c, abi: comptrollerAbi, functionName: "_setSeizePaused", args: [false] });
}

export async function calm(opts: { touch?: boolean } = {}) {
  console.log("calm: honest feeds, pools at market, markets unpaused (admin)");
  for (const ctx of chains()) {
    await setFeed(ctx, ctx.dep.feedLRT, LRT_USD, opts.touch);
    await setFeed(ctx, ctx.dep.feedYUSD, YUSD_USD, opts.touch);
    await settlePool(ctx, "lrtPool", LRT_USD, opts.touch ?? false);
    await settlePool(ctx, "yusdPool", YUSD_USD, opts.touch ?? false);
    await unpauseAll(ctx);
  }
  const rc = reactive();
  for (const asset of [LRT, YUSD]) {
    const latched = (await rc.pub.readContract({ address: rc.address, abi: reactiveAbi, functionName: "latched", args: [asset] })) as number;
    if (latched !== 0) {
      const sentAt = Date.now();
      const hash = await rc.wallet.writeContract({ address: rc.address, abi: reactiveAbi, functionName: "rearm", args: [asset], chain: rc.chain, account: rc.wallet.account!, maxPriorityFeePerGas: 1_000_000_000n });
      await rc.pub.waitForTransactionReceipt({ hash });
      console.log(`  rearmed asset ${asset} (${Date.now() - sentAt}ms)`);
    }
  }
}

// ---------------------------------------------------------------- incident replays

/** Moonwell wrsETH, Base, 4 Nov 2025. GROSS rule, fired by the oracle print itself. */
export async function wrsEth() {
  console.log("\n=== Replay: Moonwell wrsETH (4 Nov 2025) — oracle reads 1,649,934x the market");
  await calm({ touch: true });
  const [base, uni] = chains();

  const from = await marks();
  const print = await send(base, { to: base.dep.feedLRT, abi: priceFeedAbi, functionName: "postAnswer", args: [feedAnswer(WRSETH_BAD)] });
  console.log(`  bad print ${usd(WRSETH_BAD, 0)} per LRT vs ${usd(LRT_USD, 0)} on both pools`);
  const trace = await traceLoop(print, from, { expectFire: true });
  printTrace(trace);

  // The attack, after the veto landed: post a sliver of LRT and borrow against it; borrow against old collateral.
  const attempts = [];
  for (const ctx of [base, uni]) {
    attempts.push(
      attempt(
        `${ctx.chain.name}: post 0.00065 LRT as collateral`,
        await sendExpectingRevert(ctx, { to: ctx.dep.cLRT, abi: cTokenAbi, functionName: "mint", args: [parseUnits("0.00065", 18)] }),
      ),
    );
    attempts.push(
      attempt(
        `${ctx.chain.name}: borrow 100,000 USDC against existing LRT`,
        await sendExpectingRevert(ctx, { to: ctx.dep.cUSDC, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("100000", 6)] }),
      ),
    );
  }
  return save("wrseth", { scenario: "wrsETH", trace, attempts });
}

/** Resolv wstUSR, 22 Mar 2026. PEG rule: one pool is a wick, two pools on two chains is a depeg. */
export async function resolv() {
  console.log("\n=== Replay: Resolv wstUSR (22 Mar 2026) — oracle $1.13, market $0.63");
  await calm({ touch: true });
  const [base, uni] = chains();

  let from = await marks();
  const dump1 = await swapTo(base, base.dep.yusdPool, RESOLV_MARKET);
  console.log("  Base Sepolia pool dumps to $0.63");
  const t1 = await traceLoop(dump1, from, { expectFire: false });
  printTrace(t1);

  from = await marks();
  const dump2 = await swapTo(uni, uni.dep.yusdPool, RESOLV_MARKET);
  console.log("  Unichain Sepolia pool dumps to $0.63");
  const t2 = await traceLoop(dump2, from, { expectFire: true });
  printTrace(t2);

  const attempts = [];
  for (const ctx of [base, uni]) {
    attempts.push(
      attempt(
        `${ctx.chain.name}: post 100,000 YUSD bought at $0.63`,
        await sendExpectingRevert(ctx, { to: ctx.dep.cYUSD, abi: cTokenAbi, functionName: "mint", args: [parseUnits("100000", 18)] }),
      ),
    );
    attempts.push(
      attempt(
        `${ctx.chain.name}: borrow 50,000 USDC`,
        await sendExpectingRevert(ctx, { to: ctx.dep.cUSDC, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("50000", 6)] }),
      ),
    );
  }
  return save("resolv", { scenario: "Resolv wstUSR", firstPool: t1, secondPool: t2, attempts });
}

/** USDe on Binance, 10 Oct 2025 shape: one venue wicks, the oracle is right. Nothing should pause. */
export async function wick() {
  console.log("\n=== Replay: single-venue wick (USDe on Binance, 10 Oct 2025 shape)");
  await calm({ touch: true });
  const [base] = chains();

  const from = await marks();
  const dip = await swapTo(base, base.dep.yusdPool, 73n * WAD / 100n);
  console.log("  Base Sepolia pool wicks to $0.73, Unichain pool and oracle stay at $1.13");
  const trace = await traceLoop(dip, from, { expectFire: false });
  printTrace(trace);

  const ok = await send(base, { to: base.dep.cUSDC, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("10", 6)] });
  const a = attempt("Base Sepolia: an ordinary 10 USDC borrow", ok);
  return save("wick", { scenario: "single-venue wick", trace, attempts: [a] });
}

/** Moonwell cbETH, Base, 15 Feb 2026. GROSS rule, the other direction: liquidations and borrowing of the asset. */
export async function cbEth() {
  console.log("\n=== Replay: Moonwell cbETH (15 Feb 2026) — oracle reads ~$1.12 for an ETH asset");
  await calm({ touch: true });
  const [base] = chains();

  // A separate borrower (Compound forbids self-liquidation): 10 LRT collateral, 15,000 USDC debt.
  const borrowerAcct = privateKeyToAccount(generatePrivateKey());
  const b = { ...base, ...clients(base.chain, borrowerAcct) } as Ctx;
  await sendValue(base, borrowerAcct.address, parseUnits("0.0005", 18));
  await send(base, { to: base.dep.lrt, abi: erc20Abi, functionName: "transfer", args: [borrowerAcct.address, parseUnits("10", 18)] });
  await send(b, { to: base.dep.lrt, abi: erc20Abi, functionName: "approve", args: [base.dep.cLRT, parseUnits("10", 18)] });
  await send(b, { to: base.dep.comptroller, abi: comptrollerAbi, functionName: "enterMarkets", args: [[base.dep.cLRT]] });
  await send(b, { to: base.dep.cLRT, abi: cTokenAbi, functionName: "mint", args: [parseUnits("10", 18)] });
  const borrow = await send(b, { to: base.dep.cUSDC, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("15000", 6)] });
  console.log(`  borrower ${borrowerAcct.address}: 10 LRT in, 15,000 USDC out ${link(BASE, borrow.hash)}`);

  const from = await marks();
  const print = await send(base, { to: base.dep.feedLRT, abi: priceFeedAbi, functionName: "postAnswer", args: [feedAnswer(CBETH_BAD)] });
  console.log(`  bad print ${usd(CBETH_BAD)} per LRT vs ${usd(LRT_USD, 0)} on both pools`);
  const trace = await traceLoop(print, from, { expectFire: true });
  printTrace(trace);

  const attempts = [];
  attempts.push(
    attempt(
      "Base Sepolia: liquidate 10 USDC of the loan to seize LRT at $1.12",
      await sendExpectingRevert(base, { to: base.dep.cUSDC, abi: cTokenAbi, functionName: "liquidateBorrow", args: [borrowerAcct.address, parseUnits("10", 6), base.dep.cLRT] }),
    ),
  );
  attempts.push(
    attempt(
      "Base Sepolia: borrow 5 LRT priced at $1.12",
      await sendExpectingRevert(base, { to: base.dep.cLRT, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("5", 18)] }),
    ),
  );
  return save("cbeth", { scenario: "cbETH", borrower: borrowerAcct.address, trace, attempts });
}

/** An admin lifts the borrow pause while the bad print is still live: the unpause itself re-arms and re-vetoes. */
export async function rearm() {
  console.log("\n=== Replay: admin unpauses while the oracle is still wrong");
  await calm({ touch: true });
  const [base] = chains();

  let from = await marks();
  const print = await send(base, { to: base.dep.feedLRT, abi: priceFeedAbi, functionName: "postAnswer", args: [feedAnswer(WRSETH_BAD)] });
  const t1 = await traceLoop(print, from, { expectFire: true });
  console.log("  bad print vetoed:");
  printTrace(t1);

  from = await marks();
  const unpause = await send(base, { to: base.dep.comptroller, abi: comptrollerAbi, functionName: "_setBorrowPaused", args: [base.dep.cUSDC, false] });
  console.log(`  admin unpauses USDC borrowing on Base: ${link(BASE, unpause.hash)}`);
  const t2 = await traceLoop(unpause, from, { expectFire: true });
  printTrace(t2);

  const attempts = [
    attempt(
      "Base Sepolia: borrow 100,000 USDC right after the unpause",
      await sendExpectingRevert(base, { to: base.dep.cUSDC, abi: cTokenAbi, functionName: "borrow", args: [parseUnits("100000", 6)] }),
    ),
  ];
  return save("rearm", { scenario: "unpause re-veto", trace: t1, secondPool: t2, attempts });
}

// ---------------------------------------------------------------- latency series

/** N full loops: bad print on Base -> Lasna -> both guardians. Restores between loops. */
export async function latency(n: number) {
  console.log(`\n=== Latency: ${n} full loops (Base Sepolia feed -> Lasna -> Base Sepolia + Unichain Sepolia)`);
  const [base] = chains();
  const loops: LoopTrace[] = [];
  for (let i = 0; i < n; i++) {
    await calm({ touch: i === 0 });
    const from = await marks();
    const print = await send(base, { to: base.dep.feedLRT, abi: priceFeedAbi, functionName: "postAnswer", args: [feedAnswer(WRSETH_BAD)] });
    const t = await traceLoop(print, from, { expectFire: true });
    loops.push(t);
    const s = Object.entries(t.onChainSeconds ?? {}).map(([c, v]) => `${c}:+${v}s`).join(" ");
    const w = Object.entries(t.wallMs ?? {}).map(([c, v]) => `${c}:${v}ms`).join(" ");
    console.log(`  loop ${i + 1}/${n}  on-chain ${s}  wall ${w}`);
  }
  const file = save("latency", { scenario: "latency", n, loops });
  await calm();
  return file;
}
