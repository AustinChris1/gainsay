import "server-only";
import type { Address, Hash } from "viem";
import { guardianAbi, reactiveAbi } from "../abi";
import { BASE, LASNA, UNI, chainDep, dep } from "../config";
import { blockTs, pub } from "./clients";

export type Marks = { lasna: string; base: string; uni: string };
export type Hop = { chainId: number; hash: Hash; blockTimestamp: number };
export type CheckedHop = Hop & {
  verdict: number;
  rule: number;
  fired: boolean;
  oracle: number;
  minMarket: number;
  maxMarket: number;
  freshVenues: number;
};
export type TraceResult = { checked: CheckedHop | null; vetoes: Hop[] };

export async function marks(): Promise<Marks> {
  const [l, b, u] = await Promise.all([pub(LASNA).getBlockNumber(), pub(BASE).getBlockNumber(), pub(UNI).getBlockNumber()]);
  return { lasna: l.toString(), base: b.toString(), uni: u.toString() };
}

/** One pass: has the reactive contract evaluated this origin tx, and have the guardians carried out the veto? */
export async function findTrace(origin: Hash, from: Marks): Promise<TraceResult> {
  const id = BigInt(origin);
  const lasna = pub(LASNA);
  const head = await lasna.getBlockNumber();
  const start = BigInt(from.lasna);
  let checked: CheckedHop | null = null;
  if (head >= start) {
    const logs = await lasna.getContractEvents({
      address: dep.lasna.reactive as Address,
      abi: reactiveAbi,
      eventName: "Checked",
      fromBlock: start,
      toBlock: head,
    });
    const hit = logs.find((l) => l.args.originTxHash === id);
    if (hit) {
      checked = {
        chainId: LASNA,
        hash: hit.transactionHash!,
        blockTimestamp: await blockTs(LASNA, hit.blockNumber!),
        verdict: Number(hit.args.verdict),
        rule: Number(hit.args.rule),
        fired: Boolean(hit.args.fired),
        oracle: Number(hit.args.oracleWad!) / 1e18,
        minMarket: Number(hit.args.minMarketWad!) / 1e18,
        maxMarket: Number(hit.args.maxMarketWad!) / 1e18,
        freshVenues: Number(hit.args.freshVenues),
      };
    }
  }

  const vetoes: Hop[] = [];
  if (checked?.fired) {
    await Promise.all(
      ([
        [BASE, from.base],
        [UNI, from.uni],
      ] as const).map(async ([chainId, fromBlock]) => {
        const c = pub(chainId);
        const h = await c.getBlockNumber();
        const logs = await c.getContractEvents({
          address: chainDep[chainId].guardian as Address,
          abi: guardianAbi,
          eventName: "Vetoed",
          fromBlock: BigInt(fromBlock),
          toBlock: h,
        });
        const hit = logs.find((l) => l.args.originTxHash === id);
        if (hit) vetoes.push({ chainId, hash: hit.transactionHash!, blockTimestamp: await blockTs(chainId, hit.blockNumber!) });
      }),
    );
  }
  return { checked, vetoes: vetoes.sort((a, b) => a.chainId - b.chainId) };
}

/** Seconds since the reactive contract last evaluated anything (Infinity if not in the last ~10 minutes of Lasna blocks). */
export async function secondsSinceLastCheck(): Promise<number> {
  const c = pub(LASNA);
  const head = await c.getBlockNumber();
  const logs = await c.getContractEvents({
    address: dep.lasna.reactive as Address,
    abi: reactiveAbi,
    eventName: "Checked",
    fromBlock: head > 600n ? head - 600n : 0n,
    toBlock: head,
  });
  const last = logs.at(-1);
  if (!last) return Infinity;
  return Math.max(0, Math.floor(Date.now() / 1000) - (await blockTs(LASNA, last.blockNumber!)));
}
