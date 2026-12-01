"use client";

import { animate, useMotionValue } from "motion/react";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { useEffect, useRef } from "react";
import { fmtUsd } from "@/lib/price";

/** A price that rolls to its new value instead of jumping, so a change on-chain is felt. */
export function LiveNumber({ value, className = "", format = fmtUsd }: { value: number | null; className?: string; format?: (n: number) => string }) {
  const mv = useMotionValue(value ?? 0);
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotionSafe();
  const first = useRef(true);

  useEffect(() => {
    if (value === null) return;
    if (first.current || reduce) {
      first.current = false;
      mv.set(value);
      if (ref.current) ref.current.textContent = format(value);
      return;
    }
    const big = Math.abs(value / (mv.get() || 1)) > 50 || Math.abs(mv.get() / (value || 1)) > 50;
    const c = animate(mv, value, {
      duration: big ? 1.1 : 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = format(v);
      },
    });
    return () => c.stop();
  }, [value, mv, reduce, format]);

  return (
    <span ref={ref} className={`tnum ${className}`}>
      {value === null ? "" : format(value)}
    </span>
  );
}
