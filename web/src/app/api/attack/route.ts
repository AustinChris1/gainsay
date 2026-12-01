import { attack } from "@/lib/server/operator";
import type { ScenarioId } from "@/lib/config";
import { SCENARIOS, checkToken, fail, json, operatorGuard, originGuard } from "../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard() ?? originGuard(req);
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: ScenarioId };
    if (!SCENARIOS.includes(scenario)) return json({ error: "Unknown scenario" }, 400);
    if (!checkToken(req, scenario)) return json({ error: "Only the visitor who started this replay can send its attack." }, 403);
    return json({ attempts: await attack(scenario) });
  } catch (e) {
    return fail(e);
  }
}
