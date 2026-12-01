# Measured loop latency

Full loops measured: **41** (origin transaction, Lasna reactive transaction, both guardian callbacks), across v1 and v2.

| Destination | p50 | p90 | p95 | max | p50 wall | p90 wall | stalls over 5s |
|---|---|---|---|---|---|---|---|
| Base Sepolia (n=41) | +1s | +2s | +2s | +29s | 2104ms | 2768ms | 1 |
| Unichain Sepolia (n=41) | +2s | +3s | +3s | +33s | 3634ms | 4751ms | 1 |

Block-time columns are destination block timestamp minus origin block timestamp, in whole seconds. Wall = callback first seen minus origin receipt seen, polled every 250 ms.
A stall is a loop where Lasna took more than 5 s to react. Lasna's block clock can also read about one second behind the origin chain, so latency is always destination minus origin, never through Lasna's clock.

## Mapped onto the Moonwell wrsETH exploit (Base, 4 Nov 2025)

Bad print at 05:44:55 UTC on Base; 12 exploit borrows from +2 s to +28 s. For each measured loop on Base Sepolia, a borrow counts as blocked if it landed after the pause. This is a count of transactions, not a share of the $3.7M.

| Borrows blocked (of 12) | Loops |
|---|---|
| 12 | 30 |
| 11 | 10 |
| 0 | 1 |

In **40 of 41** loops, 11 or more of the 12 borrows would have reverted. At the median loop (+1s) that is 12 of 12. When the loop takes +2 s, the first and largest line (1,206,000 cbXRP at +2 s) lands in the same second as the pause and is counted as getting through. A stalled loop blocks fewer, none in the slowest one recorded.
