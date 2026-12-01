"use client";

import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { INCIDENTS } from "@/lib/evidence";

export function Incidents() {
  return (
    <section aria-labelledby="incidents-h" className="paper bg-paper text-ink">
      <div className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end">
          <h2 id="incidents-h" className="font-display text-[clamp(2.25rem,5vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.035em] text-balance">
            Five times the oracle and the market disagreed.
          </h2>
          <p className="max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/70">
            Hardcoding an oracle protects borrowers from a wick and hands lenders&apos; money to anyone who notices a real depeg. Protocols had to pick one failure. Each row is the price each witness gave, what it cost, and what Gainsay would have paused.
          </p>
        </div>

        <div className="mt-16 hidden grid-cols-[minmax(0,5fr)_minmax(64px,1fr)_minmax(0,5fr)] border-b border-ink/15 pb-3 text-sm font-medium text-ink/60 md:grid">
          <span>The oracle said</span>
          <span />
          <span className="pl-6">The market said</span>
        </div>

        <ol className="mt-2">
          {INCIDENTS.map((inc, i) => {
            const fires = inc.direction !== "wick";
            return (
              <motion.li
                key={inc.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-12% 0px" }}
                transition={{ duration: 0.7, delay: i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 gap-y-4 border-b border-ink/15 py-10 md:grid-cols-[minmax(0,5fr)_minmax(64px,1fr)_minmax(0,5fr)] md:gap-y-0"
              >
                <div className="md:pr-6">
                  <p className="text-sm text-ink/60">
                    <span className="font-semibold text-ink">{inc.name}</span> · {inc.where} · {inc.date}
                  </p>
                  <p className="tnum mt-3 font-mono text-[clamp(1.9rem,3.6vw,3rem)] font-medium leading-none tracking-[-0.03em]">{inc.claim}</p>
                  <p className="mt-2 text-sm text-ink/60">{inc.claimNote}</p>
                </div>

                <div className="flex items-stretch md:justify-center" aria-hidden>
                  <motion.div
                    initial={{ scaleY: 0 }}
                    whileInView={{ scaleY: 1 }}
                    viewport={{ once: true, margin: "-20% 0px" }}
                    transition={{ duration: 0.55, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: "50% 0%" }}
                    className={`hidden w-2.5 rounded-full md:block ${fires ? "bg-veto-deep" : "border-l-2 border-dashed border-ink/30 bg-transparent"}`}
                  />
                  <motion.div
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: "0% 50%" }}
                    className={`h-2 w-24 rounded-full md:hidden ${fires ? "bg-veto-deep" : "border-t-2 border-dashed border-ink/30"}`}
                  />
                </div>

                <div className="md:pl-6">
                  <p className="tnum font-mono text-[clamp(1.9rem,3.6vw,3rem)] font-medium leading-none tracking-[-0.03em] text-ink/55">{inc.reality}</p>
                  <p className="mt-2 text-sm text-ink/60">{inc.realityNote}</p>
                </div>

                <div className="mt-2 grid gap-4 md:col-span-3 md:mt-8 md:grid-cols-[minmax(0,5fr)_minmax(64px,1fr)_minmax(0,5fr)]">
                  <p className="max-w-[52ch] text-[0.95rem] leading-relaxed text-ink/80 md:pr-6">{inc.cost}</p>
                  <span className="hidden md:block" />
                  <div className="md:pl-6">
                    <p className={`max-w-[52ch] text-[0.95rem] leading-relaxed ${fires ? "text-veto-deep" : "text-ink/80"}`}>
                      <span className="font-semibold">{fires ? `Gainsay, ${inc.rule.toLowerCase()} rule: ` : "Gainsay: "}</span>
                      {inc.gainsay}
                    </p>
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {inc.sources.map((s) => (
                        <a key={s.href} href={s.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink/60 underline decoration-ink/25 hover:text-ink">
                          {s.label}
                          <ArrowUpRight size={13} aria-hidden />
                        </a>
                      ))}
                    </p>
                  </div>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
