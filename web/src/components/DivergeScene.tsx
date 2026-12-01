"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { MOONWELL, moonwell, report } from "@/lib/evidence";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const W = 1000;
const H = 540;
const PAD = { l: 64, r: 28, t: 36, b: 64 };
const T0 = -4;
const T1 = 30;
const x = (t: number) => PAD.l + ((t - T0) / (T1 - T0)) * (W - PAD.l - PAD.r);
const LOG0 = Math.log10(0.25);
const LOG1 = Math.log10(4e6);
const y = (eth: number) => PAD.t + (1 - (Math.log10(eth) - LOG0) / (LOG1 - LOG0)) * (H - PAD.t - PAD.b);

const BAD = 1_649_934.6;
const p50 = report["Base Sepolia"].p50s;
const p95 = report["Base Sepolia"].p90s; // the bar sits at p90; the stall is stated, not hidden
const blocked = MOONWELL.filter((m) => m.offset > p95).length;

const STEPS = [
  { t: "05:44:55 UTC", h: "Moonwell's wrsETH feed prints 1,649,934.6 ETH.", b: "One token, priced at about $5.8 billion, on Base." },
  { t: "same second", h: "Every pool still trades it at about 1 ETH.", b: "Two witnesses, two prices. Nothing on-chain compares them." },
  { t: "+2s to +28s", h: "Twelve borrows. $3.7M of bad debt.", b: "The first lands two seconds after the print. A human pauses the markets afterwards." },
  {
    t: `+${p50}s p50, +${p95}s p90`,
    h: `With Gainsay the bar comes down. ${blocked} of 12 borrows bounce.`,
    b: `In ${moonwell.elevenPlus} of ${moonwell.loops} live loops on Base Sepolia, 11 or 12 would have reverted. One loop stalled on Lasna for about 29 s and stopped none.`,
  },
];

export function DivergeScene() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", still: "(prefers-reduced-motion: reduce)" },
        (ctx) => {
          const still = ctx.conditions?.still;
          const q = gsap.utils.selector(root);
          const counter = { v: 1 };
          const out = q("[data-counter]")[0] as HTMLElement | undefined;
          const setCounter = () => {
            if (out) out.textContent = `${counter.v.toLocaleString("en-US", { maximumFractionDigits: 1 })} ETH`;
          };

          if (still) {
            gsap.set(q("[data-draw]"), { strokeDashoffset: 0 });
            gsap.set(q("[data-tick]"), { opacity: 1 });
            gsap.set(q("[data-bar]"), { scaleY: 1 });
            gsap.set(q("[data-after]"), { opacity: 1 });
            counter.v = BAD;
            setCounter();
            setStep(3);
            return;
          }

          q("[data-draw]").forEach((el) => {
            const len = (el as unknown as SVGPathElement).getTotalLength();
            gsap.set(el, { strokeDasharray: len, strokeDashoffset: len });
          });
          gsap.set(q("[data-tick]"), { opacity: 0, y: 8 });
          gsap.set(q("[data-bar]"), { scaleY: 0, transformOrigin: "50% 0%" });
          gsap.set(q("[data-after]"), { opacity: 0 });

          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: root.current,
              start: "top top",
              end: "+=2600",
              scrub: 0.6,
              pin: q("[data-pin]")[0],
              onUpdate: (st) => setStep(Math.min(3, Math.floor(st.progress * 4.02))),
            },
          });
          tl.to(q("[data-draw='stem']"), { strokeDashoffset: 0, duration: 0.4 })
            .to(q("[data-draw='oracle']"), { strokeDashoffset: 0, duration: 0.8 }, ">")
            .to(counter, { v: BAD, duration: 0.8, onUpdate: setCounter, ease: "power3.in" }, "<")
            .to(q("[data-draw='market']"), { strokeDashoffset: 0, duration: 0.8 }, ">-0.1")
            .to(q("[data-tick]"), { opacity: 1, y: 0, stagger: 0.07, duration: 0.25 }, ">")
            .to(q("[data-bar]"), { scaleY: 1, duration: 0.35, ease: "power4.out" }, ">+0.15")
            .to(q("[data-after]"), { opacity: 1, stagger: 0.04, duration: 0.2 }, "<+0.1");
        },
      );
      return () => mm.revert();
    },
    { scope: root },
  );

  const ticks = [0.25, 1, 10, 100, 1e3, 1e4, 1e5, 1e6];
  const s = STEPS[step];

  return (
    <section ref={root} aria-labelledby="diverge-h" className="relative border-y border-line">
      <div data-pin className="mx-auto grid min-h-dvh max-w-[1320px] grid-cols-1 content-center gap-8 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12">
        <div className="flex flex-col justify-center">
          <h2 id="diverge-h" className="sr-only">
            The Moonwell wrsETH exploit, second by second
          </h2>
          <ol className="flex gap-1.5" aria-hidden>
            {STEPS.map((_, i) => (
              <li key={i} className={`h-1 w-8 rounded-full transition-colors duration-500 ${i <= step ? "bg-paper" : "bg-line-strong"}`} />
            ))}
          </ol>
          <div className="mt-8 min-h-[13rem]" aria-live="polite">
            <p className="tnum font-mono text-sm text-veto">{s.t}</p>
            <p className="mt-3 font-display text-[clamp(1.75rem,3.2vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-balance">{s.h}</p>
            <p className="mt-4 max-w-[46ch] text-muted">{s.b}</p>
          </div>
          <p className="mt-6 text-xs text-dim">
            Exploit times from{" "}
            <a className="underline hover:text-paper" href="https://forum.moonwell.fi/t/wrseth-oracle-malfunction-11-4-25/2017" target="_blank" rel="noreferrer">
              Moonwell&apos;s post-mortem
            </a>
            . Gainsay&apos;s bar is the measured p90 on Base Sepolia, not an estimate.
          </p>
        </div>

        <figure className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby="diverge-cap">
            {ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgba(244,241,234,0.07)" />
                <text x={PAD.l - 10} y={y(v) + 4} textAnchor="end" className="fill-dim font-mono text-[11px]">
                  {v >= 1e3 ? `${v / 1e3 >= 1e3 ? `${v / 1e6}M` : `${v / 1e3}k`}` : v}
                </text>
              </g>
            ))}
            {[0, 5, 10, 15, 20, 25, 30].map((t) => (
              <text key={t} x={x(t)} y={H - PAD.b + 22} textAnchor="middle" className="fill-dim font-mono text-[11px]">
                {t === 0 ? "print" : `+${t}s`}
              </text>
            ))}
            <text x={PAD.l} y={18} className="fill-dim font-mono text-[11px]">
              ETH per wrsETH, log scale
            </text>

            <path data-draw="stem" d={`M${x(T0)} ${y(1)} H${x(0)}`} stroke="#f4f1ea" strokeWidth={3} fill="none" strokeLinecap="round" />
            <path data-draw="oracle" d={`M${x(0)} ${y(1)} L${x(0.9)} ${y(BAD)} H${x(T1)}`} stroke="#f4f1ea" strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <path data-draw="market" d={`M${x(0)} ${y(1)} H${x(T1)}`} stroke="rgba(244,241,234,0.45)" strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray="1 0" />
            <text x={x(T1)} y={y(BAD) - 12} textAnchor="end" className="fill-paper font-mono text-[13px]">
              oracle <tspan data-counter>1 ETH</tspan>
            </text>
            <text x={x(T1)} y={y(1) - 12} textAnchor="end" className="fill-muted font-mono text-[13px]">
              market ~1 ETH
            </text>

            <g data-bar>
              <rect x={x(p95) - 5} y={PAD.t} width={10} height={H - PAD.t - PAD.b} rx={5} fill="#ff6b42" />
              <line x1={x(p50)} x2={x(p50)} y1={PAD.t} y2={H - PAD.b} stroke="#ff6b42" strokeWidth={1.5} strokeDasharray="3 5" />
              <text x={x(p95) + 12} y={PAD.t + 14} className="fill-veto font-mono text-[12px]">
                borrow paused, +{p95}s p90
              </text>
            </g>

            {MOONWELL.map((m, i) => {
              const after = m.offset > p95;
              const cx = x(m.offset);
              const cy = H - PAD.b - 22;
              return (
                <g
                  key={m.at}
                  data-tick
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  role="img"
                  aria-label={`${m.at} UTC, ${m.borrowed}, ${after ? "blocked" : "lands before the pause"}`}
                  className="cursor-default outline-none"
                >
                  <rect x={cx - 14} y={cy - 18} width={28} height={36} fill="transparent" />
                  <circle cx={cx} cy={cy} r={hover === i ? 8 : 6} fill={after ? "#0e1116" : "#ff6b42"} stroke={after ? "rgba(244,241,234,0.5)" : "#ff6b42"} strokeWidth={2} />
                  {after && (
                    <path data-after d={`M${cx - 4} ${cy - 4} L${cx + 4} ${cy + 4} M${cx + 4} ${cy - 4} L${cx - 4} ${cy + 4}`} stroke="#f4f1ea" strokeWidth={1.75} strokeLinecap="round" />
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute z-10 rounded-lg border border-line-strong bg-ink-2 px-3 py-2 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
              style={{ left: `${(x(MOONWELL[hover].offset) / W) * 100}%`, bottom: "22%", transform: "translateX(-50%)" }}
            >
              <p className="tnum font-mono text-paper">
                {MOONWELL[hover].at} UTC, +{MOONWELL[hover].offset}s
              </p>
              <p className="text-muted">Borrowed {MOONWELL[hover].borrowed}</p>
              <p className={MOONWELL[hover].offset > p95 ? "text-paper" : "text-veto"}>
                {MOONWELL[hover].offset > p95 ? "Blocked: borrow already paused" : "Lands before the pause"}
              </p>
            </div>
          )}
          <figcaption id="diverge-cap" className="sr-only">
            Oracle price of wrsETH jumps from 1 ETH to 1,649,934.6 ETH at 05:44:55 UTC while the market stays near 1 ETH. Twelve exploit borrows follow between 2 and 28 seconds later. Gainsay pauses borrowing at {p95} seconds (p90 of measured loops), so {blocked} of the 12 would revert.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
