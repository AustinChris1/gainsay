"use client";

import { motion } from "motion/react";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";

/** The "diverge and stop" mark: one price splits into two readings and a bar comes down where they part. */
export function Mark({ size = 28, animate = false, className = "" }: { size?: number; animate?: boolean; className?: string }) {
  const reduce = useReducedMotionSafe();
  const play = animate && !reduce;
  const ease = [0.16, 1, 0.3, 1] as const;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="Gainsay">
      <motion.path
        d="M8 32 H22 L54 14"
        fill="none"
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={play ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease }}
      />
      <motion.path
        d="M22 32 L54 50"
        fill="none"
        stroke="var(--color-veto)"
        strokeWidth={6}
        strokeLinecap="round"
        initial={play ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.7, delay: 0.35, ease }}
      />
      <motion.line
        x1={40}
        y1={8}
        x2={40}
        y2={56}
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
        initial={play ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.35, delay: 1.0, ease }}
      />
    </svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-paper">
      <Mark size={size} />
      <span className="font-display text-[1.35rem] font-bold leading-none tracking-[-0.03em]">gainsay</span>
    </span>
  );
}
