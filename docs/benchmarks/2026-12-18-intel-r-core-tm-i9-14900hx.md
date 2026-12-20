# Benchmark 2026-12-18

- CPU: Intel(R) Core(TM) i9-14900HX (32 logical cores), 32 GB RAM
- Windows 10.0.26300, Electron 45.8.2
- Synthetic local pages (3000 DOM nodes, live title); test mode disables background throttling. Compare runs on the same machine only.

| Measurement | Result |
|---|---|
| Start-up to first page shown, 30 accounts configured (ms) | 620 |
| Memory after start, 1 of 30 accounts awake (MB) | 514 |
| Wake a sleeping account until its page is ready, median (ms) | 280 |
| Memory with 12 accounts awake (MB) | 2043 |
| Idle CPU with 12 accounts awake, all processes (% of one core, 10 s) | 0.5 |
| Switch between awake accounts, click to page shown, median (ms) | 36 |
| Switch between awake accounts, 95th percentile (ms) | 67 |
| Memory after 60 switches (MB) | 2090 |
| Memory with all 30 accounts awake (MB) | 4537 |
| Memory after putting 29 background accounts to sleep (MB) | 701 |
| Sleep/wake cycles: 25 wakes, median wake (ms) | 208 |
| Memory after 5 sleep/wake cycles of 5 accounts (MB) | 701 |
| Crash: detect, show recovery page, reload until ready (ms) | 353 |
| Memory released by deleting 5 awake accounts (MB) | 534 |
