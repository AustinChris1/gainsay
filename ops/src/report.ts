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
  // v1 and v2 share the same loop path (feed -> Lasna react -> two guardian callbacks), so both count.
  const loops: LoopTrace[] = [];
  for (const sub of [["deployments", "v1", "runs"], ["deployments", "runs"]]) {
    const dir = resolve(ROOT, ...sub);
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    } catch {
      continue;
    }
    for (const f of files) {
      const run = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
      const candidates: LoopTrace[] = [...(run.loops ?? []), run.trace, run.secondPool].filter(Boolean);
      for (const t of candidates) if (t?.vetoes?.length === 2) loops.push(t);
    }
  }
  return loops;
}

const STALL_SECONDS = 5;

export function report() {
  const loops = collectLoops();
  const stats: Record<string, unknown> = { loops: loops.length, stallSeconds: STALL_SECONDS };
  const lines: string[] = [];

  lines.push("# Measured loop latency", "");
  lines.push(`Full loops measured: **${loops.length}** (origin transaction, Lasna reactive transaction, both guardian callbacks), across v1 and v2.`, "");
  lines.push("| Destination | p50 | p90 | p95 | max | p50 wall | p90 wall | stalls over 5s |", "|---|---|---|---|---|---|---|---|");

  for (const [chainId, name] of [[BASE, "Base Sepolia"], [UNI, "Unichain Sepolia"]] as const) {
    const sec = loops.map((l) => l.onChainSeconds?.[chainId]).filter((x): x is number => x !== undefined);
    const ms = loops.map((l) => l.wallMs?.[chainId]).filter((x): x is number => x !== undefined);
    const row = {
      n: sec.length,
      p50s: pct(sec, 50),
      p90s: pct(sec, 90),
      p95s: pct(sec, 95),
      maxs: Math.max(...sec),
      p50ms: pct(ms, 50),
      p90ms: pct(ms, 90),
      p95ms: pct(ms, 95),
      maxms: Math.max(...ms),
      stalls: sec.filter((x) => x > STALL_SECONDS).length,
    };
    stats[name] = row;
    lines.push(`| ${name} (n=${row.n}) | +${row.p50s}s | +${row.p90s}s | +${row.p95s}s | +${row.maxs}s | ${row.p50ms}ms | ${row.p90ms}ms | ${row.stalls} |`);
  }

  // Moonwell was on Base: for every measured loop, how many of the 12 exploit borrows land after the pause?
  const baseSec = loops.map((l) => l.onChainSeconds?.[BASE]).filter((x): x is number => x !== undefined);
  const perLoop = baseSec.map((L) => MOONWELL.filter((t) => t.offset > L).length);
  const dist: Record<string, number> = {};
  for (const b of perLoop) dist[b] = (dist[b] ?? 0) + 1;
  const p50 = pct(baseSec, 50);
  const atP50 = MOONWELL.filter((t) => t.offset > p50).length;
  const elevenPlus = perLoop.filter((b) => b >= 11).length;

  lines.push(
    "",
    "Block-time columns are destination block timestamp minus origin block timestamp, in whole seconds. Wall = callback first seen minus origin receipt seen, polled every 250 ms.",
    "A stall is a loop where Lasna took more than 5 s to react. Lasna's block clock can also read about one second behind the origin chain, so latency is always destination minus origin, never through Lasna's clock.",
    "",
    "## Mapped onto the Moonwell wrsETH exploit (Base, 4 Nov 2025)",
    "",
    "Bad print at 05:44:55 UTC on Base; 12 exploit borrows from +2 s to +28 s. For each measured loop on Base Sepolia, a borrow counts as blocked if it landed after the pause. This is a count of transactions, not a share of the $3.7M.",
    "",
    "| Borrows blocked (of 12) | Loops |",
    "|---|---|",
    ...Object.entries(dist)
      .sort((a, b) => Number(b[0]) - Number(a[0]))
      .map(([k, v]) => `| ${k} | ${v} |`),
    "",
    `In **${elevenPlus} of ${baseSec.length}** loops, 11 or more of the 12 borrows would have reverted. At the median loop (+${p50}s) that is ${atP50} of 12. When the loop takes +2 s, the first and largest line (1,206,000 cbXRP at +2 s) lands in the same second as the pause and is counted as getting through. A stalled loop blocks fewer, none in the slowest one recorded.`,
  );
  stats.moonwell = { chain: "Base Sepolia", total: MOONWELL.length, atP50, p50Seconds: p50, distribution: dist, elevenPlus, loops: baseSec.length };

  writeFileSync(resolve(ROOT, "deployments", "report.json"), JSON.stringify(stats, null, 2));
  writeFileSync(resolve(ROOT, "LATENCY.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
}
