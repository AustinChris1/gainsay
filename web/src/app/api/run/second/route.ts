import { secondLeg } from "@/lib/server/operator";
import { marks } from "@/lib/server/trace";
import type { ScenarioId } from "@/lib/config";
import { SCENARIOS, fail, json, operatorGuard } from "../../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard();
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: ScenarioId };
    if (scenario !== "resolv" && scenario !== "rearm") return json({ error: "No second leg for this scenario" }, 400);
    if (!SCENARIOS.includes(scenario)) return json({ error: "Unknown scenario" }, 400);
    const from = await marks();
    return json({ marks: from, origins: await secondLeg(scenario) });
  } catch (e) {
    return fail(e);
  }
}
