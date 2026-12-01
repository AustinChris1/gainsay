import { attack } from "@/lib/server/operator";
import type { ScenarioId } from "@/lib/config";
import { SCENARIOS, fail, json, operatorGuard } from "../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard();
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: ScenarioId };
    if (!SCENARIOS.includes(scenario)) return json({ error: "Unknown scenario" }, 400);
    return json({ attempts: await attack(scenario) });
  } catch (e) {
    return fail(e);
  }
}
