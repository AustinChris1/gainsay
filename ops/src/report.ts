import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, ROOT, UNI } from "./config.js";
import type { LoopTrace } from "./lib.js";

/**
 * Moonwell wrsETH exploit, Base, 4 Nov 2025 (forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017).
 * Bad print at 05:44:55 UTC. The 12 exploit transactions, sorted by time, with seconds after the print.
 */
export const MOONWELL = [
  { at: "05:44:57", offset: 2, borrowed: "1,206,000 cbXRP" },
  { at: "05:44:59", offset: 4, borrowed: "80,000 EURC" },
  { at: "05:45:01", offset: 6, borrowed: "73,300 EURC" },
  { at: "05:45:03", offset: 8, borrowed: "80,000 USDC" },
  { at: "05:45:05", offset: 10, borrowed: "101,000 AERO" },
  { at: "05:45:11", offset: 16, borrowed: "21 wstETH" },
  { at: "05:45:13", offset: 18, borrowed: "20.5 wstETH" },
  { at: "05:45:15", offset: 20, borrowed: "20.5 wstETH" },
  { at: "05:45:17", offset: 22, borrowed: "24 cbETH" },
  { at: "05:45:19", offset: 24, borrowed: "24 cbETH" },
  { at: "05:45:21", offset: 26, borrowed: "20 wstETH" },
  { at: "05:45:23", offset: 28, borrowed: "101,000 AERO" },
];

function pct(xs: number[], p: number) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1);
  return s[Math.max(0, i)];
}

export function collectLoops(): LoopTrace[] {
  const dir = resolve(ROOT, "deployments", "runs");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const loops: LoopTrace[] = [];
  for (const f of files) {
    const run = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const candidates: LoopTrace[] = [...(run.loops ?? []), run.trace, run.secondPool].filter(Boolean);
    for (const t of candidates) if (t?.vetoes?.length) loops.push(t);
  }
  return loops;
}

export function report() {
  const loops = collectLoops();
  const stats: Record<string, unknown> = { loops: loops.length };
  const lines: string[] = [];

  lines.push("# Measured loop latency", "");
  lines.push(`Full loops measured: **${loops.length}** (origin transaction → Lasna reactive transaction → guardian callback).`, "");
  lines.push("| Destination | p50 on-chain | p95 on-chain | p50 wall | p95 wall | max wall |", "|---|---|---|---|---|---|");

  let baseP95 = 0;
  for (const [chainId, name] of [[BASE, "Base Sepolia"], [UNI, "Unichain Sepolia"]] as const) {
    const sec = loops.map((l) => l.onChainSeconds?.[chainId]).filter((x): x is number => x !== undefined);
    const ms = loops.map((l) => l.wallMs?.[chainId]).filter((x): x is number => x !== undefined);
    const row = {
      n: sec.length,
      p50s: pct(sec, 50),
      p95s: pct(sec, 95),
      p50ms: pct(ms, 50),
      p95ms: pct(ms, 95),
      maxms: Math.max(...ms),
    };
    stats[name] = row;
    if (chainId === BASE) baseP95 = row.p95s;
    lines.push(`| ${name} (n=${row.n}) | ${row.p50s}s | ${row.p95s}s | ${row.p50ms}ms | ${row.p95ms}ms | ${row.maxms}ms |`);
  }

  lines.push(
    "",
    "On-chain = destination block timestamp minus origin block timestamp (whole seconds).",
    "Wall = time the callback was first seen minus time the origin receipt was seen, polled every 250 ms.",
    "Lasna's block clock can read about one second behind the origin chain, so a Lasna timestamp may precede its origin; latency is always destination minus origin, never through Lasna's clock.",
    "",
    "## Mapped onto the Moonwell wrsETH exploit (Base, 4 Nov 2025)",
    "",
    `Bad print at 05:44:55 UTC on Base. A borrow is counted as blocked if it landed more than Base Sepolia's p95 on-chain loop (${baseP95}s) after the print. This is a count of transactions, not a share of the $3.7M.`,
    "",
    "| Time (UTC) | Seconds after print | Borrowed | With Gainsay |",
    "|---|---|---|---|",
  );
  let blocked = 0;
  for (const tx of MOONWELL) {
    const ok = tx.offset > baseP95;
    if (ok) blocked++;
    lines.push(`| ${tx.at} | +${tx.offset}s | ${tx.borrowed} | ${ok ? "blocked (borrow paused)" : "lands before the pause"} |`);
  }
  const first = MOONWELL.find((t) => t.offset <= baseP95);
  lines.push("", `**${blocked} of ${MOONWELL.length}** exploit transactions land after the pause at the measured p95.`);
  if (first) lines.push(`The one that does not is the first and largest line, ${first.borrowed} at +${first.offset}s: Gainsay cannot stop a borrow that lands before its own loop completes.`);
  stats.moonwell = { blocked, total: MOONWELL.length, thresholdSeconds: baseP95, chain: "Base Sepolia", missed: first ?? null };

  writeFileSync(resolve(ROOT, "deployments", "report.json"), JSON.stringify(stats, null, 2));
  writeFileSync(resolve(ROOT, "LATENCY.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
}
