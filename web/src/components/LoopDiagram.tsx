"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { report } from "@/lib/evidence";

function Node({ logo, logoW = 22, title, lines, accent = false }: { logo: string; logoW?: number; title: string; lines: string[]; accent?: boolean }) {
  return (
    <div className={`relative rounded-2xl border p-5 ${accent ? "border-paper/40 bg-paper text-ink" : "border-line bg-ink-2"}`}>
      <div className="flex items-center gap-2.5">
        <Image src={logo} alt="" width={logoW} height={22} className="h-[22px] w-auto rounded-[4px]" />
        <p className="font-display font-semibold tracking-[-0.01em]">{title}</p>
      </div>
      <ul className={`mt-3 space-y-1 font-mono text-[12.5px] ${accent ? "text-ink/70" : "text-muted"}`}>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function Wire({ label, delay = 0, veto = false }: { label?: string; delay?: number; veto?: boolean }) {
  const reduce = useReducedMotionSafe();
  return (
    <div className="relative flex min-h-10 items-center md:min-h-0">
      <div className={`h-px w-full ${veto ? "bg-veto/50" : "bg-line-strong"}`} />
      {!reduce && (
        <motion.span
          aria-hidden
          className={`absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${veto ? "bg-veto" : "bg-paper"}`}
          initial={{ left: "0%", opacity: 0 }}
          animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.2, delay, ease: [0.45, 0, 0.55, 1] }}
        />
      )}
      {label && <span className="tnum absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-veto">{label}</span>}
    </div>
  );
}

export function LoopDiagram() {
  const b = report["Base Sepolia"];
  const u = report["Unichain Sepolia"];
  return (
    <section aria-labelledby="loop-h" className="border-t border-line">
      <div className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end">
          <h2 id="loop-h" className="font-display text-[clamp(2.25rem,5vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.035em] text-balance">
            One reaction. Every chain.
          </h2>
          <p className="max-w-[58ch] leading-relaxed text-muted">
            A keeper on Base would be faster on Base. It cannot see Unichain. The reactive contract on Lasna is the only place that hears both chains&apos; feeds and pools, decides, and
            pauses both lending markets from a single transaction. No bot, no off-chain key.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,3fr)_minmax(40px,1fr)_minmax(0,3fr)_minmax(40px,1fr)_minmax(0,3fr)] md:gap-0">
          <div className="space-y-4">
            <Node logo="/logos/base.svg" title="Base Sepolia" lines={["AnswerUpdated (feed)", "Swap on v4 PoolManager"]} />
            <Node logo="/logos/unichain.svg" title="Unichain Sepolia" lines={["AnswerUpdated (feed)", "Swap on v4 PoolManager"]} />
          </div>
          <div className="flex flex-col justify-center gap-24 md:gap-28">
            <Wire delay={0} />
            <Wire delay={0.4} />
          </div>
          <Node
            logo="/logos/reactive-mark.svg"
            title="Reactive Lasna"
            lines={["GainsayReactive.react()", "judge(): gross | peg | none", "emit Checked, always", "requestCallback x2 when it fires"]}
            accent
          />
          <div className="flex flex-col justify-center gap-24 md:gap-28">
            <Wire label={`p50 ${(b.p50ms / 1000).toFixed(1)}s`} delay={1.6} veto />
            <Wire label={`p50 ${(u.p50ms / 1000).toFixed(1)}s`} delay={2.0} veto />
          </div>
          <div className="space-y-4">
            <Node logo="/logos/compound.svg" logoW={17} title="Guardian, Base" lines={["pauseGuardian of a", "Compound v2 comptroller", "_setBorrowPaused / _setMintPaused"]} />
            <Node logo="/logos/compound.svg" logoW={17} title="Guardian, Unichain" lines={["pauseGuardian of a", "Compound v2 comptroller", "_setSeizePaused when underpriced"]} />
          </div>
        </div>

        <dl className="mt-14 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-line pt-8 sm:grid-cols-4">
          {[
            ["Base Sepolia, block time", `+${b.p50s}s p50 · +${b.p95s}s p95`],
            ["Base Sepolia, wall clock", `${b.p50ms} ms p50 · ${b.p95ms} ms p95`],
            ["Unichain Sepolia, block time", `+${u.p50s}s p50 · +${u.p95s}s p95`],
            ["Unichain Sepolia, wall clock", `${u.p50ms} ms p50 · ${u.p95ms} ms p95`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="tnum mt-1 font-mono text-paper">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-dim">
          {report.loops} full loops, origin transaction to guardian callback, measured on live testnets. {report["Base Sepolia"].stalls} stalled on Lasna (max +{report["Base Sepolia"].maxs}s) and is included. Lasna&apos;s block clock can read about a second behind Base, so latency is
          always destination minus origin.
        </p>
      </div>
    </section>
  );
}
