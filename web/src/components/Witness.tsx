"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { BASE, UNI, chainMeta } from "@/lib/config";
import { fmtPct, judge } from "@/lib/price";
import type { LiveState } from "@/hooks/useSystemState";
import { LiveNumber } from "./LiveNumber";

type Row = { key: "lrt" | "yusd"; name: string; detail: string };
const ROWS: Row[] = [
  { key: "lrt", name: "LRT", detail: "liquid restaked ETH, wrsETH and cbETH shape" },
  { key: "yusd", name: "YUSD", detail: "yield-bearing dollar, wstUSR and xUSD shape" },
];

function vetoActive(s: LiveState | null) {
  return !!s && s.chains.some((c) => Object.values(c.flags).some(Boolean));
}

export function Spine({ veto, className = "" }: { veto: boolean; className?: string }) {
  return (
    <motion.div
      aria-hidden
      className={`rounded-full ${className}`}
      initial={false}
      animate={{ width: veto ? 12 : 2, backgroundColor: veto ? "#ff6b42" : "rgba(244,241,234,0.28)" }}
      transition={{ type: "spring", stiffness: 520, damping: 26 }}
    />
  );
}

function ChainTag({ chainId }: { chainId: number }) {
  const m = chainMeta[chainId as keyof typeof chainMeta];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <Image src={m.logo} alt="" width={14} height={14} className="rounded-[3px]" />
      {m.short}
    </span>
  );
}

export function Witness({ state, error }: { state: LiveState | null; error: string | null }) {
  const veto = vetoActive(state);
  const base = state?.chains.find((c) => c.chainId === BASE);
  const uni = state?.chains.find((c) => c.chainId === UNI);

  return (
    <div className="relative">
      <div className="grid grid-cols-1 gap-y-6 md:grid-cols-[minmax(0,5fr)_minmax(64px,1fr)_minmax(0,5fr)] md:gap-y-0">
        <div className="hidden items-baseline justify-between border-b border-line pb-3 md:flex md:pr-6">
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em]">The oracle says</h2>
          <span className="text-xs text-muted">Chainlink-format feed, Base Sepolia</span>
        </div>
        <div className="hidden md:block" />
        <div className="hidden items-baseline justify-between border-b border-line pb-3 md:flex md:pl-6">
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em]">The market says</h2>
          <span className="text-xs text-muted">Uniswap v4 pools, live</span>
        </div>

        {ROWS.map((row) => {
          const oracle = base?.feeds[row.key] ?? null;
          const mb = base?.pools[row.key] ?? null;
          const mu = uni?.pools[row.key] ?? null;
          const j = oracle && mb && mu ? judge(oracle, [mb, mu]) : null;
          const worst = j ? j.ratios.reduce((a, r) => (Math.abs(r - 1) > Math.abs(a - 1) ? r : a), 1) : null;
          return (
            <div key={row.key} className="contents">
              <div className="flex flex-col justify-center py-6 md:pr-6">
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-sm font-semibold text-muted">
                    <span className="md:hidden">Oracle · </span>
                    {row.name}
                  </span>
                  <span className="text-xs text-dim">{row.detail}</span>
                </div>
                <LiveNumber value={oracle} className="mt-1 font-mono text-[clamp(2.4rem,5.2vw,4.25rem)] font-medium leading-none tracking-[-0.03em]" />
              </div>
              <div className="relative z-10 flex items-center justify-start md:justify-center md:py-6">
                <span
                  className={`tnum relative z-10 rounded-full border px-2.5 py-1 font-mono text-xs transition-colors ${
                    j && j.verdict ? "border-veto bg-veto text-ink" : "border-line-strong bg-ink text-muted"
                  }`}
                  aria-label={worst ? `Disagreement ${fmtPct(worst)}` : "Disagreement unknown"}
                >
                  {worst ? fmtPct(worst) : "..."}
                </span>
              </div>
              <div className="flex flex-col justify-center gap-2 border-b border-line pb-6 md:border-0 md:py-6 md:pl-6">
                <span className="font-display text-sm font-semibold text-muted md:hidden">Market · {row.name}</span>
                {[
                  [BASE, mb],
                  [UNI, mu],
                ].map(([id, v]) => (
                  <div key={id as number} className="flex items-baseline justify-between gap-4">
                    <ChainTag chainId={id as number} />
                    <LiveNumber value={v as number | null} className="font-mono text-[clamp(1.5rem,2.6vw,2.15rem)] leading-none tracking-[-0.02em]" />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-1/2 z-0 hidden -translate-x-1/2 justify-center md:flex">
        <Spine veto={veto} className="h-full" />
      </div>

      <p className="mt-4 flex items-center gap-2 text-xs text-dim" aria-live="polite">
        <span className={`h-1.5 w-1.5 rounded-full ${error || veto ? "bg-veto" : state ? "bg-ok" : "bg-dim"}`} />
        {error
          ? `Could not reach the chains: ${error}`
          : state
            ? veto
              ? "Veto in force: a market on Base or Unichain is paused right now."
              : `Read from Base Sepolia, Unichain Sepolia and Lasna ${new Date(state.at).toLocaleTimeString()}`
            : "Reading the chains..."}
      </p>
    </div>
  );
}
