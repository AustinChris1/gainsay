"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { allLoops, moonwell, replays, report } from "@/lib/evidence";
import { BASE, LASNA, UNI, RULE, VERDICT, chainMeta, dep, txUrl, addrUrl } from "@/lib/config";

const W = 1000;
const ROW_H = 64;
const PAD = { l: 150, r: 24, t: 20, b: 44 };
const MAX_MS = 5000;

function LatencyStrip() {
  const loops = useMemo(() => allLoops(), []);
  const [hover, setHover] = useState<{ chain: number; i: number } | null>(null);
  const rows = [
    { id: BASE, stats: report["Base Sepolia"] },
    { id: UNI, stats: report["Unichain Sepolia"] },
  ];
  const H = PAD.t + rows.length * ROW_H + PAD.b;
  const x = (ms: number) => PAD.l + (Math.min(ms, MAX_MS) / MAX_MS) * (W - PAD.l - PAD.r);

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby="lat-cap">
        {[0, 1000, 2000, 3000, 4000, 5000].map((ms) => (
          <g key={ms}>
            <line x1={x(ms)} x2={x(ms)} y1={PAD.t} y2={H - PAD.b} stroke="rgba(244,241,234,0.07)" />
            <text x={x(ms)} y={H - PAD.b + 22} textAnchor="middle" className="fill-dim font-mono text-[11px]">
              {ms / 1000}s
            </text>
          </g>
        ))}
        {rows.map((r, ri) => {
          const cy = PAD.t + ri * ROW_H + ROW_H / 2;
          const m = chainMeta[r.id as keyof typeof chainMeta];
          return (
            <g key={r.id}>
              <text x={0} y={cy + 4} className="fill-paper text-[13px]">
                {m.name}
              </text>
              <line x1={x(r.stats.p50ms)} x2={x(r.stats.p50ms)} y1={cy - 20} y2={cy + 20} stroke="#f4f1ea" strokeWidth={2} />
              <text x={x(r.stats.p50ms)} y={cy - 24} textAnchor="middle" className="fill-muted font-mono text-[10.5px]">
                p50
              </text>
              <line x1={x(r.stats.p95ms)} x2={x(r.stats.p95ms)} y1={cy - 14} y2={cy + 14} stroke="#f4f1ea" strokeWidth={1.5} strokeDasharray="2 3" />
              <text x={x(r.stats.p95ms)} y={cy - 24} textAnchor="middle" className="fill-dim font-mono text-[10.5px]">
                p95
              </text>
              {loops.map((l, i) => {
                const ms = l.wallMs?.[String(r.id)];
                if (ms === undefined) return null;
                const jitter = ((i * 37) % 17) - 8;
                const v = l.vetoes.find((h) => h.chainId === r.id);
                const active = hover?.chain === r.id && hover.i === i;
                return (
                  <a
                    key={i}
                    href={v ? txUrl(r.id, v.hash) : undefined}
                    target="_blank"
                    rel="noreferrer"
                    onPointerEnter={() => setHover({ chain: r.id, i })}
                    onPointerLeave={() => setHover(null)}
                    onFocus={() => setHover({ chain: r.id, i })}
                    onBlur={() => setHover(null)}
                    aria-label={`${m.name} loop ${i + 1}: ${ms} ms`}
                  >
                    <rect x={x(ms) - 8} y={cy + jitter - 8} width={16} height={16} fill="transparent" />
                    <circle cx={x(ms)} cy={cy + jitter} r={active ? 6.5 : 4.5} fill={m.color} stroke="#0e1116" strokeWidth={2} />
                    {ms > MAX_MS && (
                      <text x={x(ms) - 10} y={cy + jitter + 4} textAnchor="end" className="fill-muted font-mono text-[10.5px]">
                        stall {(ms / 1000).toFixed(1)}s
                      </text>
                    )}
                  </a>
                );
              })}
            </g>
          );
        })}
      </svg>
      {hover &&
        (() => {
          const l = loops[hover.i];
          const ms = l.wallMs?.[String(hover.chain)] ?? 0;
          const s = l.onChainSeconds?.[String(hover.chain)];
          return (
            <div
              className="pointer-events-none absolute z-10 rounded-lg border border-line-strong bg-ink-2 px-3 py-2 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
              style={{ left: `${(x(ms) / W) * 100}%`, top: hover.chain === BASE ? "0%" : "38%", transform: "translate(-50%, -100%)" }}
            >
              <p className="tnum font-mono text-paper">{ms} ms wall clock</p>
              <p className="tnum text-muted">+{s}s between block timestamps</p>
              <p className="text-dim">Click to open the callback transaction</p>
            </div>
          );
        })()}
      <figcaption id="lat-cap" className="mt-2 text-xs text-dim">
        Each dot is one full loop, v1 and v2 together: time from the origin transaction&apos;s receipt to the guardian&apos;s callback being seen, polled every 250 ms. Solid line p50, dashed p95.
      </figcaption>
    </figure>
  );
}

function Tx({ chainId, hash, label }: { chainId: number; hash: string; label: string }) {
  const m = chainMeta[chainId as keyof typeof chainMeta];
  return (
    <a href={txUrl(chainId, hash)} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1.5 text-muted hover:text-paper">
      <span className="text-xs">{label}</span>
      <span className="tnum font-mono text-xs underline decoration-line-strong group-hover:decoration-paper">
        {hash.slice(0, 8)}...{hash.slice(-4)}
      </span>
      <span className="sr-only">on {m?.name}</span>
      <ArrowUpRight size={12} aria-hidden />
    </a>
  );
}

function Ledger() {
  const list = replays();
  return (
    <ol className="divide-y divide-line border-y border-line">
      {list.map((r) => {
        const traces = [r.firstPool, r.trace, r.secondPool].filter(Boolean) as NonNullable<typeof r.trace>[];
        return (
          <li key={r.file} className="grid gap-4 py-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_minmax(0,4fr)]">
            <div>
              <p className="font-display text-lg font-semibold">{r.scenario}</p>
              <p className="tnum font-mono text-xs text-dim">{r.file.replace(/^.*?-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d).*$/, "$1 $2:$3 UTC")}</p>
            </div>
            <div className="space-y-3">
              {traces.map((t) => (
                <div key={t.origin.hash} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Tx chainId={t.origin.chainId} hash={t.origin.hash} label="origin" />
                  {t.checked && <Tx chainId={LASNA} hash={t.checked.hash} label={t.checked.fired ? `${VERDICT[t.checked.verdict]}, ${RULE[t.checked.rule].toLowerCase()}` : "checked, no veto"} />}
                  {t.vetoes.map((v) => (
                    <Tx key={v.hash} chainId={v.chainId} hash={v.hash} label={`veto ${chainMeta[v.chainId as keyof typeof chainMeta].short} +${t.onChainSeconds?.[String(v.chainId)]}s`} />
                  ))}
                </div>
              ))}
            </div>
            <ul className="space-y-1.5">
              {(r.attempts ?? []).map((a) => (
                <li key={a.hash} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className={`font-mono text-xs ${a.reverted ? "text-veto" : "text-ok"}`}>{a.reverted ? "REVERTED" : "WENT THROUGH"}</span>
                  <a href={txUrl(a.chainId, a.hash)} target="_blank" rel="noreferrer" className="text-muted underline decoration-line-strong hover:text-paper">
                    {a.label}
                  </a>
                  {a.reason && a.reverted && <span className="font-mono text-xs text-dim">&quot;{a.reason}&quot;</span>}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

function Contracts() {
  const rows: [string, number, string][] = [
    ["GainsayReactive", LASNA, dep.lasna.reactive],
    ["GainsayGuardian", BASE, dep.base.guardian],
    ["GainsayGuardian", UNI, dep.unichain.guardian],
    ["Compound v2 comptroller", BASE, dep.base.comptroller],
    ["Compound v2 comptroller", UNI, dep.unichain.comptroller],
    ["LRT price feed", BASE, dep.base.feedLRT],
    ["Uniswap v4 PoolManager", BASE, dep.base.poolManager],
    ["Uniswap v4 PoolManager", UNI, dep.unichain.poolManager],
  ];
  return (
    <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
      {rows.map(([name, chainId, a]) => (
        <div key={`${name}-${chainId}`} className="flex items-baseline justify-between gap-4 border-b border-line py-2">
          <dt className="text-sm">
            {name} <span className="text-dim">· {chainMeta[chainId as keyof typeof chainMeta].short}</span>
          </dt>
          <dd>
            <a href={addrUrl(chainId, a)} target="_blank" rel="noreferrer" className="tnum font-mono text-xs text-muted underline decoration-line-strong hover:text-paper">
              {a.slice(0, 6)}...{a.slice(-4)}
            </a>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Proof() {
  const m = moonwell;
  return (
    <section id="proof" aria-labelledby="proof-h" className="scroll-mt-16 border-t border-line">
      <div className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end">
          <h2 id="proof-h" className="font-display text-[clamp(2.25rem,5vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.035em] text-balance">
            Every claim on this page is a transaction.
          </h2>
          <p className="max-w-[58ch] leading-relaxed text-muted">
            Replayed against each of the {m.loops} measured loops on Base Sepolia, Moonwell&apos;s exploit loses 11 or 12 of its {m.total} borrows in {m.elevenPlus}. In the one loop where
            Lasna stalled for about 29 seconds, it loses none. Every number links to its transaction.
          </p>
        </div>

        <div className="mt-14">
          <LatencyStrip />
        </div>

        <h3 className="mt-20 font-display text-2xl font-semibold tracking-[-0.02em]">Recorded replays</h3>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">Origin, Lasna decision, both guardian callbacks, then the attacker&apos;s transactions sent after the veto. Every link opens the explorer.</p>
        <div className="mt-6">
          <Ledger />
        </div>

        <h3 className="mt-20 font-display text-2xl font-semibold tracking-[-0.02em]">Deployed contracts</h3>
        <div className="mt-6">
          <Contracts />
        </div>
      </div>
    </section>
  );
}
