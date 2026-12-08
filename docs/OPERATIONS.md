# Operations and troubleshooting

| Symptom | Check and action |
|---|---|
| Portal still starting | Run `docker compose logs --tail=100 backstage postgres`. Wait for the backend plugin initialization and catalog ingestion. The UI at localhost:17080 shows a loading state until then. |
| No weighted score yet | Open Tech Insights, confirm `bankingReliability` exists, then click Reassess services. Each committed collection is evaluated and written to weighted history. Inspect the Tech Insights backend logs for storage or rule errors. |
| UNKNOWN rate, SLI or p95 | Confirm traffic is running. Inspect Prometheus Targets and query `sum by (service) (bank_window_requests)`. The scorecard needs a fresh scraped heartbeat and the SLI needs nonzero traffic. Check the Docker VM clock after sleep or resume. |
| Several instrumented targets go UNKNOWN together on Docker Desktop | Inspect `docker compose logs --tail=50 prometheus` for out-of-order rule evaluations. Compare successive `docker compose exec -T control date -u` outputs with UTC on the host. After a clock correction, `docker compose restart prometheus` restarts only the lab scraper and keeps its history. Wait for two new scrapes, then reassess. Recurring clock jumps can interrupt collection again. |
| Short-lived scores change after an experiment | The rolling two-minute window must fill with healthy traffic. Historical resilience checks require another trial. |
| Legacy target is down | The legacy service intentionally omits /metrics and /ready. Its business requests still receive traffic and its /health endpoint works. |
| Ranks seem unusually low on first launch | Run `python scripts/lab.py chaos`. No synthetic history is seeded. Inspect individual gates and coverage. |
| Grafana panels have no lines | Select an instrumented service and a time range with traffic. The default observation window is two minutes. Long-window panels need about 99% of expected scrapes over the requested horizon. |
| Database authentication fails after editing .env | The PostgreSQL image keeps existing credentials in the persistent volume. Use the original local credential or explicitly migrate the role. |
| An experiment gets interrupted | Use Emergency stop. Wait for the local TTL to elapse if the service was unreachable, then repeat the experiment. |
| Startup reports a port conflict | Check host ports 17080, 17007, 19090 and 13001. Portal base URL, catalog links and Grafana links assume these ports. |
| Kind image pulls fail | Check that Linux containers are enabled and inspect Kind's node logs. The main lab runs independently of the optional cluster. |

## Operating boundaries

All published ports bind to IPv4 loopback. Guest sign-in and viewer access to Grafana are local demo conveniences. The private bridge is a trust boundary and the local database account can create Backstage plugin databases. Operate the lab on a trusted workstation. Production needs SSO, authorization, scoped database roles, network policy, secret management, authentication between internal services, and independent approval/budget controls for chaos runs. The sample password values are local defaults.

PostgreSQL data and Prometheus samples use named volumes. Grafana dashboards and data sources are provisioned files. The UI reads real observations from the current deployment. Startup, clock discontinuities, extremely sparse traffic and intentional monitoring gaps reduce coverage. Small probe samples illustrate control behavior. Production SLOs need meaningful user journeys, longer windows, load diversity and coordinated incident policies. The lab uses a stateless synthetic domain and does not model durable financial transactions or certify regulatory compliance.

## Relation to Soundcheck

Soundcheck inspired the idea of continuous, evidence-backed engineering standards in a developer portal. Here the standards, weights, rule files, gates and integration code live in the repository. The implementation uses the open-source Backstage catalog, community Tech Insights and its JSON checker. This lab has no dependency on Spotify's commercial plugin or proprietary UI.
