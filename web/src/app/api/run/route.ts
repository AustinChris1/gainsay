import { readState } from "@/lib/server/state";
import { trigger } from "@/lib/server/operator";
import { marks } from "@/lib/server/trace";
import type { ScenarioId } from "@/lib/config";
import { SCENARIOS, fail, json, operatorGuard } from "../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard();
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: ScenarioId };
    if (!SCENARIOS.includes(scenario)) return json({ error: "Unknown scenario" }, 400);
    const state = await readState();
    if (!state.calm) return json({ error: "Markets need a reset first", reasons: state.calmReasons, needsReset: true }, 409);
    if (state.reactive.balance < 0.3) return json({ error: "The reactive contract is low on lREACT; top it up before running." }, 503);
    const from = await marks();
    const origins = await trigger(scenario);
    return json({ marks: from, origins });
  } catch (e) {
    return fail(e);
  }
}
