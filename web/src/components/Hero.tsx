"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowDown, Play } from "lucide-react";
import { useSystemState } from "@/hooks/useSystemState";
import { Witness } from "./Witness";

export function Hero() {
  const { state, error } = useSystemState(4000);
  const ease = [0.16, 1, 0.3, 1] as const;
  return (
    <section aria-labelledby="hero-h" className="mx-auto max-w-[1320px] px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
        <Witness state={state} error={error} />
      </motion.div>

      <div className="mt-14 grid gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-end">
        <motion.h1
          id="hero-h"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.15, ease }}
          className="font-display text-[clamp(2.75rem,7vw,6rem)] font-bold leading-[0.92] tracking-[-0.04em] text-balance"
        >
          When the market gainsays the oracle, <span className="text-veto">borrowing stops.</span>
        </motion.h1>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.35 }}>
          <p className="max-w-[46ch] leading-relaxed text-muted">
            A Reactive Network contract compares a lending market&apos;s price feed with live Uniswap v4 pools on Base and Unichain. When they disagree, one reaction pauses the
            actions that profit from it, on both chains, in about a second.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/live"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-veto px-5 font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-0.5"
            >
              <Play size={16} aria-hidden /> Run a live replay
            </Link>
            <Link
              href="#proof"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-5 text-paper transition-colors hover:border-paper"
            >
              See the proof <ArrowDown size={16} aria-hidden />
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
