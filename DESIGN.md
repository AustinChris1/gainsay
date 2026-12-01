# Design

The Gainsay site is a two-witness record: the oracle testifies on the left, the market on the right, and the veto is the spine down the middle. Source of truth: `web/src/app/globals.css` and `web/src/components/`.

## Mark

"Diverge and stop": one price splits into two readings and a bar comes down where they part. Paper stroke for the oracle line and the bar, vermilion for the market line. `web/src/components/Mark.tsx` (animatable), `web/src/app/icon.svg` (favicon on ink). Tested at 16 px and on ink and paper.

## Color

| Token | Value | Use |
|---|---|---|
| `ink` | #0E1116 | page ground |
| `ink-2`, `ink-3` | #151A22, #1D2430 | raised surfaces, chart surface |
| `paper` | #F4F1EA | text on ink; ground of evidence bands (incidents, limits) |
| `muted`, `dim` | #A3AAB4, #727A86 | secondary and tertiary text |
| `line`, `line-strong` | paper at 12% / 24% | hairline rules |
| `veto` | #FF6B42 (#C2401C on paper) | reserved: the spine, fired verdicts, reverted transactions, primary action |
| `chain-base`, `chain-uni` | #6E8BFF, #E04DB8 | chart series only; validated for CVD on the dark chart surface (ΔE 12.1) |
| `ok` | #7FD1A8 | "went through", healthy status dot |

Restrained strategy: neutrals plus one accent. Vermilion never decorates.

## Type

- Display: Bricolage Grotesque 600-700, tracking -0.02 to -0.04em, headings balanced.
- Body: Geist.
- Data: JetBrains Mono, only for prices, hashes, addresses, times; always `tabular-nums slashed-zero` (`.tnum`).

## Layout

- The witness grid: `5fr | 1fr | 5fr`, oracle left, spine centre, market right. Incidents, the rule lab and the console reuse it.
- Max width 1320 px, 20/32 px gutters, sections 96-128 px vertical rhythm.
- Mobile: columns stack; each cell labels itself ("Oracle · LRT", "Market · LRT"); the spine becomes a horizontal pill.

## Components

Witness (live), Spine, LiveNumber (rolls to new values), DivergeScene (pinned GSAP scroll scene on Moonwell's real timeline), Incidents (claim | bar | reality rows on paper), RuleLab (the contract's `judge()` in the browser), LoopDiagram (real chain and protocol logos), Proof (latency strip plot with hover and links, replay ledger, contract table), Console (scenario radio group, step list, attack results, live flags table, Lasna activity feed).

## Motion

- Signature: the spine. At rest a 2 px line; on a veto it springs to a 12 px vermilion bar. On scroll, the diverge scene draws the oracle line rising, the market line flat, the 12 borrows, then the bar dropping at the measured p90.
- Entrances: exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), content visible by default.
- `prefers-reduced-motion`: the scroll scene renders its final state; pulses stop; numbers jump instead of rolling. Hydration-safe through `useReducedMotionSafe`.

## Browser surfaces

Selection in vermilion on ink (ink on paper bands), vermilion caret and focus ring, themed scrollbars, tabular numerals for every number.
