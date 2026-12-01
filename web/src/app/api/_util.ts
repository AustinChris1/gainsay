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
