# From banking lab to configurable platform

This page records which demo assumptions existed, where they went, and what an existing installation needs to do. Short version: nothing. `python scripts/lab.py up` keeps the same Compose project, volumes, service ids, retriever id and history.

## Demo assumptions found

| Assumption | Where it was hardcoded | Now |
|---|---|---|
| Six service names | `model.ts` allowlist, `Dashboard.tsx`, `app-config.yaml` locations, Prometheus targets, tests | Services come from `reliability.yaml` files that match catalog Components. The demo's six live in [environments/demo/services.yaml](../environments/demo/services.yaml) |
| `localhost:17007`, `13001`, `19090`, container ports | `app-config.yaml`, `Dashboard.tsx` Grafana links, `control.py`, tests | Own mode takes `PORTAL_URL`, `PORTAL_PORT`, `POSTGRES_*` from `.env` ([app-config.own.yaml](../backstage/app-config.own.yaml)). Grafana links come from `links.dashboard` and `/status`. The demo keeps its ports |
| `/health`, `/ready`, `/metrics`, `/internal/evidence` | `collect.py`, `control.py`, `checks.json` texts | Any URL per service in `spec.endpoints`. `/internal/evidence` is used only by the demo adapter |
| `bank_*` metrics and recording rules | `collect.py`, Prometheus rules | PromQL templates per service with `$selector` and `$window`; generic defaults use `http_requests_total` |
| Two-minute SLI window, Docker kernel clock | `collect.py`, `window.py`, UI texts | `spec.slo.window` per service; freshness judged by Prometheus' clock. The demo still reports `2m` |
| 29 checks, weights, Gold gates, 90/75/50 bands, 150 s expiry | `model.ts`, `Dashboard.tsx` | Versioned `ScoringProfile`; the demo uses [banking-demo 1.0.0](../reliability/profiles/banking-demo.yaml) with the original values |
| Experiments, `profile.json`, `RUNBOOK.md`, Compose as deployment manifest | `control.py`, `collect.py` | Demo-only capabilities. In own mode these checks are Unknown with a reason unless the profile omits them |
| Owner = operational contact in `profile.json` | `retriever` | Catalog `spec.owner`; optional `spec.onCall` |
| Fault injection always reachable | `portal.ts` | Only when `RELIABILITY_CONTROL_URL` is set (demo). Own mode answers 403 |
| Tests assume 29 checks and six services | `tests/smoke.py`, `tests/client.py` | Smoke accepts `>= 29` Tech Insights checks (the `apiSpec` example adds one); demo profile assertions unchanged |

## Plan as executed

1. Keep Backstage catalog and Tech Insights as the source of identity and the rules engine.
2. Move evidence collection behind a read-only collector with adapters and a network policy.
3. Make scoring read a profile snapshot stored with each fact row.
4. Run the demo through the same path with a `demo` adapter that calls the existing controller, then prove nothing changed with the existing tests.
5. Add own mode as a separate Compose file and project per environment.
6. Prove it with a non-banking service and an isolated acceptance test.

## What changed for an existing demo installation

- **Data.** The Compose project name (`banking-reliability-lab`) and volumes (`pgdata`, `promdata`) are unchanged. The fact retriever id stays `bankingReliability`; its version moved to 1.2.0. Rows written before this change have no profile snapshot and are scored with `banking-demo 1.0.0`, which reproduces the earlier weights, gates and window.
- **Service ids.** Unchanged.
- **Containers.** A `collector` container joins the demo. `lab.py up` builds it. The UI container (`ui`, port 17080) starts when the sreledger repository is checked out next to this one.
- **Checks.** One check, `apiSpec`, was added to the catalog as the adapter example. It is not in the demo profile, so demo scores do not change.
- **Rollback.** Restore the previous `docker-compose.yml` and `backstage/` sources and run `lab.py up`. History rows written by the new version carry an extra `profile` field in their context, which the old code ignores.
