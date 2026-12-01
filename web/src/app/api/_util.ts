import { createHmac, timingSafeEqual } from "node:crypto";
import { hasOperator } from "@/lib/server/clients";

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

export function fail(e: unknown, status = 500) {
  const message = e instanceof Error ? e.message.split("\n")[0] : String(e);
  return json({ error: message }, status);
}

export const SCENARIOS = ["wrseth", "resolv", "cbeth", "wick", "rearm"] as const;

export function operatorGuard() {
  if (!hasOperator()) return json({ error: "Live replays are disabled: the server has no operator key configured." }, 503);
  return null;
}

/** Writes are only accepted from this site's own pages, not from scripts on other origins. */
export function originGuard(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return json({ error: "Requests must come from the Gainsay site." }, 403);
  return null;
}

// A run token proves the caller started the replay, so only they can drive its next steps or reset it early.
const TOKEN_TTL_MS = 5 * 60_000;
const secret = () => createHmac("sha256", process.env.OPERATOR_PRIVATE_KEY ?? "").update("gainsay-run-token").digest();

export function issueToken(scenario: string) {
  const body = `${scenario}.${Date.now()}`;
  const sig = createHmac("sha256", secret()).update(body).digest("hex");
  return `${body}.${sig}`;
}

export function checkToken(req: Request, scenario?: string) {
  const t = req.headers.get("x-run-token") ?? "";
  const [s, ts, sig] = t.split(".");
  if (!s || !ts || !sig) return false;
  const want = createHmac("sha256", secret()).update(`${s}.${ts}`).digest();
  const got = Buffer.from(sig, "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return false;
  if (Date.now() - Number(ts) > TOKEN_TTL_MS) return false;
  return !scenario || s === scenario;
}
