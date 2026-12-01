---
version: 1
slug: "web-src-app-page-tsx"
primary_target: "web/src/app/page.tsx"
related_targets: ["web/src/app/live/page.tsx"]
---

# Surface brief: Gainsay site (landing + live console)

Scope: `/` (Persuade) and `/live` (Operate). Visitor: hackathon judges first, lending risk teams second. Action: run a live replay, then check the proof. Proof: deployments/runs/*.json, deployments/report.json, sourced incidents in PRODUCT.md. Constraint: real on-chain data or recorded real runs only; the feed is the one labelled stand-in.

## Direction contract

THESIS: The site is a two-witness record. The oracle testifies on the left, the market on the right, and Gainsay's veto is the spine down the middle. It refuses the hero-plus-feature-cards-plus-stats-strip landing.

OWN-WORLD: Ink #0E1116 ground, paper #F4F1EA evidence bands, vermilion #FF6B42 reserved for the spine, fired verdicts and reverted txs only. Bricolage Grotesque display, Geist body, JetBrains Mono only for prices, hashes, addresses, times. Hairline column rules; the spine is 2px at rest and drops to a 12px vermilion bar when it vetoes.

STORY: The visitor sees live oracle and pool readings agree, presses Run, watches the spine drop on Base and Unichain within seconds, sees the attack txs bounce, then reads the incidents as claim|reality pairs, the latency proof mapped onto Moonwell's 12 borrows, and the limits.

FIRST VIEWPORT: Nav: mark and wordmark left, Live console and GitHub right. Below, a 5fr|1fr|5fr grid: left "Oracle says" with live LRT and YUSD feed prices in 64px tabular numerals; centre the animated spine; right "Market says" with Base and Unichain v4 pool prices. Under it, spanning: "When the market gainsays the oracle, borrowing stops." at about 72px, primary "Run a live replay", secondary "See the proof".

FORM: Oracle | veto | market, position 5 of my 7 ranked structures, seed key b5ef5567. Signature interaction: the spine. On scroll the two readings drift apart and the bar comes down (GSAP); on /live it drops in real time when a Vetoed event lands.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
