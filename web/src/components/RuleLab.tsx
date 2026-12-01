"use client";

import { useId, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Ban, CircleCheck, Lock } from "lucide-react";
import { PARAMS } from "@/lib/config";
import { fmtPct, judge } from "@/lib/price";
import { Spine } from "./Witness";

type Preset = { id: string; label: string; oracle: number; a: number; b: number };
const PRESETS: Preset[] = [
  { id: "calm", label: "Agree", oracle: 1.13, a: 1.13, b: 1.129 },
  { id: "wick", label: "One venue wicks", oracle: 1.13, a: 0.73, b: 1.13 },
  { id: "resolv", label: "Resolv shape", oracle: 1.13, a: 0.63, b: 0.64 },
  { id: "wrseth", label: "wrsETH shape", oracle: 1_649_934, a: 1, b: 1 },
  { id: "cbeth", label: "cbETH shape", oracle: 1.12, a: 2200, b: 2201 },
];

// Log-scale slider: 0..1000 maps to 1e-3 .. 1e7.
const toPos = (v: number) => Math.round(((Math.log10(v) + 3) / 10) * 1000);
const fromPos = (p: number) => 10 ** ((p / 1000) * 10 - 3);
const fmt = (v: number) =>
  v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : v >= 1 ? v.toFixed(2) : v.toFixed(4);

function Dial({ label, value, onChange, tone }: { label: string; value: number; onChange: (v: number) => void; tone: string }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm text-muted">
          {label}
        </label>
        <span className="tnum font-mono text-lg">{fmt(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={1000}
        value={toPos(value)}
        onChange={(e) => onChange(fromPos(Number(e.target.value)))}
        className={`mt-2 h-11 w-full cursor-pointer appearance-none bg-transparent ${tone}
          [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-line-strong
          [&::-webkit-slider-thumb]:-mt-2.5 [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-ink [&::-webkit-slider-thumb]:bg-current
          [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-line-strong [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-ink [&::-moz-range-thumb]:bg-current`}
      />
    </div>
  );
}

const ACTIONS = {
  0: [],
  1: ["New collateral of this asset", "Borrowing on every borrowable market"],
  2: ["Liquidations (Compound v2 has one global seize pause)", "Borrowing of this asset"],
} as const;

export function RuleLab() {
  const [p, setP] = useState<Preset>(PRESETS[2]);
  const [oracle, setOracle] = useState(p.oracle);
  const [a, setA] = useState(p.a);
  const [b, setB] = useState(p.b);
  const j = useMemo(() => judge(oracle, [a, b]), [oracle, a, b]);
  const load = (x: Preset) => {
    setP(x);
    setOracle(x.oracle);
    setA(x.a);
    setB(x.b);
  };
  const veto = j.verdict !== 0;

  return (
    <section aria-labelledby="rules-h" className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end">
        <h2 id="rules-h" className="font-display text-[clamp(2.25rem,5vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.035em] text-balance">
          Two rules decide. Try to fool them.
        </h2>
        <p className="max-w-[58ch] leading-relaxed text-muted">
          <span className="text-paper">Gross:</span> any one deep, fresh pool {PARAMS.grossRatio}x away from the oracle is a malfunction.{" "}
          <span className="text-paper">Peg:</span> every fresh pool, at least {PARAMS.minPegVenues}, {PARAMS.pegBps / 100}% or more away is a depeg. This panel runs the
          same decision as <code className="font-mono text-[0.9em] text-paper">GainsayReactive.judge()</code>, in your browser. The live console runs it on-chain.
        </p>
      </div>

      <div className="mt-12 flex flex-wrap gap-2" role="group" aria-label="Load a scenario">
        {PRESETS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => load(x)}
            aria-pressed={p.id === x.id}
            className={`h-10 rounded-full border px-4 text-sm transition-colors duration-200 ${
              p.id === x.id ? "border-paper bg-paper text-ink" : "border-line-strong text-muted hover:border-paper hover:text-paper"
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className="mt-8 grid grid-cols-1 overflow-hidden rounded-2xl border border-line md:grid-cols-[minmax(0,5fr)_minmax(64px,1fr)_minmax(0,5fr)]">
        <div className="bg-ink-2 p-6 sm:p-8">
          <p className="font-display text-lg font-semibold">The oracle says</p>
          <div className="mt-6">
            <Dial label="Price feed" value={oracle} onChange={setOracle} tone="text-paper" />
          </div>
        </div>
        <div className="flex items-center justify-center bg-ink-2 py-6 md:py-0">
          <Spine veto={veto} className="h-16 md:h-full md:max-h-56" />
        </div>
        <div className="space-y-6 bg-ink-2 p-6 sm:p-8">
          <p className="font-display text-lg font-semibold">The market says</p>
          <Dial label="Pool on Base" value={a} onChange={setA} tone="text-chain-base" />
          <Dial label="Pool on Unichain" value={b} onChange={setB} tone="text-chain-uni" />
        </div>
      </div>

      <motion.div
        key={`${j.verdict}-${j.rule}`}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className={`mt-6 grid gap-6 rounded-2xl border p-6 sm:p-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] ${veto ? "border-veto/50 bg-veto/[0.07]" : "border-line"}`}
        aria-live="polite"
      >
        <div>
          <p className="flex items-center gap-2 font-display text-2xl font-semibold tracking-[-0.02em]">
            {veto ? <Ban className="text-veto" size={22} aria-hidden /> : <CircleCheck className="text-ok" size={22} aria-hidden />}
            {veto ? (j.verdict === 1 ? "Oracle above market" : "Oracle below market") : "No veto"}
          </p>
          <p className="mt-2 text-muted">
            {veto
              ? `${j.rule === 1 ? "Gross" : "Peg"} rule. One react() asks the guardians on Base and Unichain to pause.`
              : j.ratios.some((r) => Math.abs(r - 1) >= PARAMS.pegBps / 10_000)
                ? "One venue disagrees, the other agrees: a wick. Gainsay records a Checked event and pauses nothing."
                : "The witnesses agree within the band. Gainsay records a Checked event and does nothing."}
          </p>
          <p className="tnum mt-4 font-mono text-sm text-dim">
            oracle / Base {fmtPct(j.ratios[0] ?? 1)} · oracle / Unichain {fmtPct(j.ratios[1] ?? 1)}
          </p>
        </div>
        <ul className="space-y-3">
          {veto ? (
            ACTIONS[j.verdict].map((x) => (
              <li key={x} className="flex items-start gap-3">
                <Lock size={18} className="mt-0.5 shrink-0 text-veto" aria-hidden />
                <span>
                  <span className="text-paper">Paused:</span> <span className="text-muted">{x}</span>
                </span>
              </li>
            ))
          ) : (
            <li className="text-muted">Every action stays open. Repaying and withdrawing always stay open.</li>
          )}
          {veto && <li className="text-sm text-dim">Repaying and withdrawing stay open. Only the comptroller admin can unpause, and an unpause while the price is still wrong re-vetoes.</li>}
        </ul>
      </motion.div>
    </section>
  );
}
