import { restore } from "@/lib/server/operator";
import { fail, json, operatorGuard } from "../_util";

export const maxDuration = 60;

export async function POST() {
  const blocked = operatorGuard();
  if (blocked) return blocked;
  try {
    return json({ sent: await restore() });
  } catch (e) {
    return fail(e);
  }
}
