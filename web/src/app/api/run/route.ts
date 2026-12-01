import { readState } from "@/lib/server/state";
import { freshen, trigger } from "@/lib/server/operator";
import { marks } from "@/lib/server/trace";
import type { ScenarioId } from "@/lib/config";
import { SCENARIOS, fail, issueToken, json, operatorGuard, originGuard } from "../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard() ?? originGuard(req);
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: ScenarioId };
    if (!SCENARIOS.includes(scenario)) return json({ error: "Unknown scenario" }, 400);
    const state = await readState();
    if (!state.calm) return json({ error: "Markets are not at rest", reasons: state.calmReasons, needsReset: true }, 409);
    if (state.reactive.balance < 0.3) return json({ error: "The reactive contract is low on lREACT; top it up before running." }, 503);
    // Make sure the contract has a fresh view of every feed and pool, then let Lasna absorb it.
    const fresh = await freshen();
    if (fresh.length) await new Promise((r) => setTimeout(r, 4000));
    const from = await marks();
    const origins = await trigger(scenario);
    return json({ marks: from, origins, freshened: fresh, token: issueToken(scenario) });
  } catch (e) {
    return fail(e);
  }
}
