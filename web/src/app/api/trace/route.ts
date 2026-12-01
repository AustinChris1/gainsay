import { connection } from "next/server";
import type { Hash } from "viem";
import { findTrace } from "@/lib/server/trace";
import { fail, json } from "../_util";

export async function GET(req: Request) {
  await connection();
  const q = new URL(req.url).searchParams;
  const origin = q.get("origin");
  const from = { lasna: q.get("lasna") ?? "", base: q.get("base") ?? "", uni: q.get("uni") ?? "" };
  if (!origin || !/^0x[0-9a-fA-F]{64}$/.test(origin) || !from.lasna || !from.base || !from.uni)
    return json({ error: "origin, lasna, base and uni are required" }, 400);
  try {
    return json(await findTrace(origin as Hash, from));
  } catch (e) {
    return fail(e, 502);
  }
}
