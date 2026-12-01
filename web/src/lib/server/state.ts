import "server-only";
import { encodePacked, formatEther, keccak256, type Address, type Hex } from "viem";
import { comptrollerAbi, poolManagerAbi, priceFeedAbi, reactiveAbi, systemAbi } from "../abi";
import { BASE, HONEST, LASNA, LRT, UNI, YUSD, chainDep, dep } from "../config";
import { priceFromSqrt } from "../price";
import { pub } from "./clients";

const SYSTEM: Address = "0x8888888888888888888888888888888888888888";
const POOLS_SLOT = `0x${6n.toString(16).padStart(64, "0")}` as Hex;

export type Flags = { mintLRT: boolean; mintYUSD: boolean; borrowUSDC: boolean; borrowLRT: boolean; seize: boolean };
export type ChainState = {
  chainId: number;
  feeds: { lrt: number; yusd: number };
  pools: { lrt: number; yusd: number };
  flags: Flags;
  guardianBalance: number;
};
export type SystemState = {
  at: number;
  blocks: Record<string, string>;
  chains: ChainState[];
  reactive: { address: Address; latched: { lrt: number; yusd: number }; balance: number; debt: number };
  calm: boolean;
  calmReasons: string[];
};

const poolSlot = (id: Hex) => keccak256(encodePacked(["bytes32", "bytes32"], [id, POOLS_SLOT]));
const sqrtOf = (word: Hex) => BigInt(word) & ((1n << 160n) - 1n);

async function readChain(chainId: typeof BASE | typeof UNI): Promise<ChainState> {
  const d = chainDep[chainId];
  const c = pub(chainId);
  const r = await c.multicall({
    allowFailure: false,
    contracts: [
      { address: d.feedLRT as Address, abi: priceFeedAbi, functionName: "latestAnswer" },
      { address: d.feedYUSD as Address, abi: priceFeedAbi, functionName: "latestAnswer" },
      { address: d.poolManager as Address, abi: poolManagerAbi, functionName: "extsload", args: [poolSlot(d.lrtPool.id as Hex)] },
      { address: d.poolManager as Address, abi: poolManagerAbi, functionName: "extsload", args: [poolSlot(d.yusdPool.id as Hex)] },
      { address: d.comptroller as Address, abi: comptrollerAbi, functionName: "mintGuardianPaused", args: [d.cLRT as Address] },
      { address: d.comptroller as Address, abi: comptrollerAbi, functionName: "mintGuardianPaused", args: [d.cYUSD as Address] },
      { address: d.comptroller as Address, abi: comptrollerAbi, functionName: "borrowGuardianPaused", args: [d.cUSDC as Address] },
      { address: d.comptroller as Address, abi: comptrollerAbi, functionName: "borrowGuardianPaused", args: [d.cLRT as Address] },
      { address: d.comptroller as Address, abi: comptrollerAbi, functionName: "seizeGuardianPaused" },
    ],
  });
  const [fL, fY, sL, sY, mintLRT, mintYUSD, borrowUSDC, borrowLRT, seize] = r as [
    bigint, bigint, Hex, Hex, boolean, boolean, boolean, boolean, boolean,
  ];
  const lp = d.lrtPool;
  const yp = d.yusdPool;
  const guardianBalance = Number(formatEther(await c.getBalance({ address: d.guardian as Address })));
  return {
    chainId,
    feeds: { lrt: Number(fL) / 1e8, yusd: Number(fY) / 1e8 },
    pools: {
      lrt: Number(priceFromSqrt(sqrtOf(sL), lp.assetIsToken0, lp.decimals0, lp.decimals1)) / 1e18,
      yusd: Number(priceFromSqrt(sqrtOf(sY), yp.assetIsToken0, yp.decimals0, yp.decimals1)) / 1e18,
    },
    flags: { mintLRT, mintYUSD, borrowUSDC, borrowLRT, seize },
    guardianBalance,
  };
}

async function readReactive() {
  const c = pub(LASNA);
  const address = dep.lasna.reactive as Address;
  const [lrt, yusd, bal, debt] = await Promise.all([
    c.readContract({ address, abi: reactiveAbi, functionName: "latched", args: [LRT] }),
    c.readContract({ address, abi: reactiveAbi, functionName: "latched", args: [YUSD] }),
    c.getBalance({ address }),
    c.readContract({ address: SYSTEM, abi: systemAbi, functionName: "debt", args: [address] }),
  ]);
  return { address, latched: { lrt: Number(lrt), yusd: Number(yusd) }, balance: Number(formatEther(bal)), debt: Number(formatEther(debt)) };
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= b * tol;

export async function readState(): Promise<SystemState> {
  const [base, uni, reactive, bB, bU, bL] = await Promise.all([
    readChain(BASE),
    readChain(UNI),
    readReactive(),
    pub(BASE).getBlockNumber(),
    pub(UNI).getBlockNumber(),
    pub(LASNA).getBlockNumber(),
  ]);
  const reasons: string[] = [];
  for (const ch of [base, uni]) {
    const name = ch.chainId === BASE ? "Base Sepolia" : "Unichain Sepolia";
    if (!near(ch.feeds.lrt, HONEST.lrt, 0.001) || !near(ch.feeds.yusd, HONEST.yusd, 0.001)) reasons.push(`${name} feed is off the honest price`);
    if (!near(ch.pools.lrt, HONEST.lrt, 0.005) || !near(ch.pools.yusd, HONEST.yusd, 0.005)) reasons.push(`${name} pool is off the honest price`);
    if (Object.values(ch.flags).some(Boolean)) reasons.push(`${name} has paused actions`);
  }
  if (reactive.latched.lrt || reactive.latched.yusd) reasons.push("a verdict is latched on Lasna");
  if (reactive.debt > 0) reasons.push("the reactive contract is in debt");
  return { at: Date.now(), blocks: { [BASE]: bB.toString(), [UNI]: bU.toString(), [LASNA]: bL.toString() }, chains: [base, uni], reactive, calm: reasons.length === 0, calmReasons: reasons };
}
