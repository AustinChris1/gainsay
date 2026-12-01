import { connection } from "next/server";
import type { Address } from "viem";
import { reactiveAbi } from "@/lib/abi";
import { LASNA, dep } from "@/lib/config";
import { pub } from "@/lib/server/clients";
import { fail, json } from "../_util";

/** The reactive contract's latest decisions on Lasna, newest first. */
export async function GET() {
  await connection();
  try {
    const c = pub(LASNA);
    const head = await c.getBlockNumber();
    const logs = await c.getContractEvents({
      address: dep.lasna.reactive as Address,
      abi: reactiveAbi,
      eventName: "Checked",
      fromBlock: head > 5000n ? head - 5000n : 0n,
      toBlock: head,
    });
    const items = logs.slice(-24).reverse().map((l) => ({
      hash: l.transactionHash,
      block: Number(l.blockNumber),
      asset: Number(l.args.assetId),
      verdict: Number(l.args.verdict),
      rule: Number(l.args.rule),
      fired: Boolean(l.args.fired),
      oracle: Number(l.args.oracleWad) / 1e18,
      minMarket: Number(l.args.minMarketWad) / 1e18,
      maxMarket: Number(l.args.maxMarketWad) / 1e18,
      originChainId: Number(l.args.originChainId),
      originTx: `0x${l.args.originTxHash!.toString(16).padStart(64, "0")}`,
    }));
    return json({ head: Number(head), items });
  } catch (e) {
    return fail(e, 502);
  }
}
