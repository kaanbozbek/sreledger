# Implementation status

- [x] Inspect the Windows, WSL and Docker host. Check the Backstage release manifest and published Tech Insights extension contracts.
- [x] Install Backstage and PostgreSQL with Docker Compose and the locked Tech Insights dependencies.
- [x] Register and exercise six independent FastAPI services. Verify catalog forward and reverse dependency relations.
- [x] Check actual Prometheus series, five Grafana dashboards, and the deliberately missing legacy target.
- [x] Verify scheduled facts, 29 JSON rules and weighted history. A recorded payment assessment survived a portal restart.
- [x] Verify the portal and service detail views with a real browser, including filtering, theme switching, chaos controls and Grafana rendering.
- [x] Exercise bounded faults, abort, configuration restore and recovery.
- [x] Run build, static analysis, unit, integration, browser and restart acceptance tests.
- [x] Deliver the local README, engineering guides, walkthrough, screenshots and LinkedIn draft.

The optional Kind profile passed a seven-deployment availability check, an HTTP business request and a rolling restart of the two payment replicas. All cluster operations used a dedicated kubeconfig.

## Recorded acceptance run

The Windows 11 x86-64 host ran Linux containers with Docker Desktop and WSL2 on December 7, 2026. The production-style portal bundle and both local images built successfully. The Compose stack served the portal, all six catalog components, five provisioned Grafana dashboards and the Prometheus API. The legacy metrics endpoint returned the intentional 404. macOS, ARM64 and a full 30-day SLO observation period were outside the executed test matrix.

| Service | Score | Gated maturity | Assessment coverage |
|---|---:|---|---:|
| Payment | 100 | Gold | 100% |
| Authentication | 100 | Gold | 100% |
| Order | 91 | Silver | 100% |
| Notification | 72 | Bronze | 100% |
| Customer | 52 | Bronze | 88% |
| Legacy integration | 13 | Critical | 71% |

These values came from the running acceptance suite. Order's failed dependency trial and missing breaker capped its maturity. The missing legacy request telemetry left its availability unknown. [Portal capture](screenshots/overview.png)

| Executed check | Observed result |
|---|---|
| ESLint, TypeScript, Ruff, Compose validation, Prometheus configuration and rule validation | Passed. Prometheus loaded 15 recording and alert rules. |
| Scoring and collector unit suites | Five TypeScript tests and four Python tests passed, including missing evidence, maturity gates and the rolling observation window. |
| API and dashboard smoke test | Verified six catalog components and owners, the native fact schema, 29 rules, five instrumented traffic sources through both Prometheus and Grafana, and stored assessments for six services. |
| Payment HTTP 500 feedback test | Experiment `a2c0d355-b9e2-4a1b-bec4-80ccaf9dbdc2` had 14/14 successful baseline probes, 0/564 during injection and 15/15 after cleanup. At three successive stages the two-minute SLI measured 100%, 57.7% and 100%. The score moved 100 → 92 → 100. The test verified the degraded point remained in history. |
| Scenario controls | Verified allowlisting, live health and readiness, configuration change and restore, increased request throughput, emergency stop, behavior reset and a subsequent successful latency trial. |
| Restart persistence | Restarted the Backstage container and retrieved the same historical payment assessment from the portal. |
| Browser acceptance | Microsoft Edge exercised guest sign-in, portal navigation, maturity filtering, theme switching, payment evidence, Chaos Lab and rendered Grafana panels. [Payment](screenshots/payment.png) · [Chaos Lab](screenshots/chaos.png) · [Grafana](screenshots/grafana.png) |

During validation, the Docker VM wall clock stepped backward by approximately four minutes. Prometheus reported out-of-order rule evaluations during those intervals. The portal orders committed observations by database revision and rejects stale runtime evidence. A workstation clock discontinuity can still produce temporary gaps in Grafana and reduced score coverage until fresh scrapes arrive. [Troubleshooting](docs/OPERATIONS.md)
