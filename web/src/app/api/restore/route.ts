import { restore } from "@/lib/server/operator";
import { secondsSinceLastCheck } from "@/lib/server/trace";
import { checkToken, fail, json, operatorGuard, originGuard } from "../_util";

export const maxDuration = 60;
const ABANDONED_AFTER_S = 90;

export async function POST(req: Request) {
  const blocked = operatorGuard() ?? originGuard(req);
  if (blocked) return blocked;
  try {
    if (!checkToken(req)) {
      const idle = await secondsSinceLastCheck();
      if (idle < ABANDONED_AFTER_S)
        return json({ error: `Someone is running a replay right now. Watch it below; the markets free up ${ABANDONED_AFTER_S - idle}s after it goes quiet.`, busy: true, retryIn: ABANDONED_AFTER_S - idle }, 409);
    }
    return json({ sent: await restore() });
  } catch (e) {
    return fail(e);
  }
}
