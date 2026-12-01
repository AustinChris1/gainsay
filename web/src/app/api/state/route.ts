import { connection } from "next/server";
import { readState } from "@/lib/server/state";
import { hasOperator } from "@/lib/server/clients";
import { fail, json } from "../_util";

export async function GET() {
  await connection();
  try {
    return json({ ...(await readState()), operator: hasOperator() });
  } catch (e) {
    return fail(e, 502);
  }
}
