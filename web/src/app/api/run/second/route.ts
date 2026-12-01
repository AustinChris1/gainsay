import { secondLeg } from "@/lib/server/operator";
import { marks } from "@/lib/server/trace";
import { checkToken, fail, json, operatorGuard, originGuard } from "../../_util";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = operatorGuard() ?? originGuard(req);
  if (blocked) return blocked;
  try {
    const { scenario } = (await req.json()) as { scenario: "resolv" | "rearm" };
    if (scenario !== "resolv" && scenario !== "rearm") return json({ error: "No second leg for this scenario" }, 400);
    if (!checkToken(req, scenario)) return json({ error: "Only the visitor who started this replay can continue it." }, 403);
    const from = await marks();
    return json({ marks: from, origins: await secondLeg(scenario) });
  } catch (e) {
    return fail(e);
  }
}
