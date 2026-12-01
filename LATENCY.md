# Measured loop latency

Full loops measured: **24** (origin transaction → Lasna reactive transaction → guardian callback).

| Destination | p50 on-chain | p95 on-chain | p50 wall | p95 wall | max wall |
|---|---|---|---|---|---|
| Base Sepolia (n=24) | 1s | 2s | 2217ms | 2768ms | 3082ms |
| Unichain Sepolia (n=24) | 2s | 3s | 3539ms | 4177ms | 4286ms |

On-chain = destination block timestamp minus origin block timestamp (whole seconds).
Wall = time the callback was first seen minus time the origin receipt was seen, polled every 250 ms.

## Mapped onto the Moonwell wrsETH exploit (Base, 4 Nov 2025)

Bad print at 05:44:55 UTC. A borrow is counted as blocked if it landed more than the p95 on-chain loop (3s) after the print.

| Time (UTC) | Seconds after print | Borrowed | With Gainsay |
|---|---|---|---|
| 05:44:57 | +2s | 1,206,000 cbXRP | lands before the pause |
| 05:44:59 | +4s | 80,000 EURC | blocked (borrow paused) |
| 05:45:01 | +6s | 73,300 EURC | blocked (borrow paused) |
| 05:45:03 | +8s | 80,000 USDC | blocked (borrow paused) |
| 05:45:05 | +10s | 101,000 AERO | blocked (borrow paused) |
| 05:45:11 | +16s | 21 wstETH | blocked (borrow paused) |
| 05:45:13 | +18s | 20.5 wstETH | blocked (borrow paused) |
| 05:45:15 | +20s | 20.5 wstETH | blocked (borrow paused) |
| 05:45:17 | +22s | 24 cbETH | blocked (borrow paused) |
| 05:45:19 | +24s | 24 cbETH | blocked (borrow paused) |
| 05:45:21 | +26s | 20 wstETH | blocked (borrow paused) |
| 05:45:23 | +28s | 101,000 AERO | blocked (borrow paused) |

**11 of 12** exploit transactions land after the pause at the measured p95.
