# Troubleshooting

Start with the **Environment** page (UI) or `python scripts/lab.py own validate --env <dir>`. Most problems show up there as a file, field, value and message.

| Symptom | Cause | Fix |
|---|---|---|
| Service missing from the list | No catalog Component with the same name, or `reliability.yaml` has an error | Check the Environment page. The `metadata.name` of both files must match |
| Service shows "not in catalog" | Catalog has not picked up the file yet, or the owner Group is missing | Wait one catalog cycle (about 30 s in own mode). Add the Group to `catalog/teams.yaml` |
| Owner check fails | `spec.owner` names a Group that is not in the catalog, or `spec.onCall` differs from the owner | Register the Group, or fix `onCall` |
| Health is Unknown "Blocked by network policy" | Host not in `spec.network.allow`, or it resolves to a blocked address | Add `host:port` or a CIDR. Metadata and link-local addresses cannot be allowed |
| Health fails "ConnectError" | Collector cannot reach the service | Set `SRELEDGER_NETWORK`, or allow the right CIDR. See [INTEGRATIONS.md](INTEGRATIONS.md#reaching-services-from-docker) |
| All telemetry checks Unknown | Prometheus not configured or unreachable, or "No scrape target matches" the selector | The reason on each check says which. Check `spec.integrations.prometheus.url` and the token |
| `rate` Unknown "query returned no data" | Metric name or selector does not match | Run the query from the evidence text in Prometheus. Override `spec.prometheus.requests` |
| `sli` Unknown "No requests in the window" | No traffic in `spec.slo.window` | Expected for idle services; widen the window |
| Query error "N series; the query must aggregate to one" | Query returns one series per label | Wrap it in `sum(...)` |
| Scores look stale | Assessment older than the profile's `maxAgeSeconds` | Select **Reassess**; check collector logs: `lab.py own logs --env <dir>` |
| `lab.py own up` fails on PostgreSQL | External server without `CREATEDB`, or wrong password | Grant `CREATEDB`, check `POSTGRES_*` in `.env` |
| Port already in use | Another environment or the demo uses it | Set `PORTAL_PORT` and `UI_PORT` in `.env` |
| UI shows "Sign-in failed" | Portal not ready yet | Wait for `lab.py own up` to report healthy; reload |
| **Add service** is greyed out | `spec.management.enabled: false`, or the environment directory is read-only for the collector | The button's tooltip names the reason. On Linux, `lab.py` runs the collector as your user; check that you own the directory |
| Form: "not in the network policy; approve this destination" | The endpoint host is not allowed yet | Select **Test connection** and tick the destination, or add it to `spec.network.allow` |
| Form: "blocked: …" for a destination | It resolves to a metadata, link-local or other refused address | Use another address; these can never be approved |
| Saved service stays "Registering" | The catalog reads new files every 30 s; a file problem stops it | Wait a minute, then check the Environment page |
| Edit and remove icons are missing for a service | It is defined in a shared file (for example `services.yaml`) or is a packaged demo service | Edit that file directly |
| Experiments page says disabled | Own mode is read-only by design | Run the demo for experiments |

Logs: `python scripts/lab.py own logs --env <dir>` (own) or `python scripts/lab.py logs` (demo). The collector prints every configuration issue on reload. Secrets are never logged.

Removing an environment: `python scripts/lab.py own down --env <dir>` stops it and keeps its database volume. To delete history as well, run `docker compose -p sreledger-<name> down --volumes` yourself after checking the project name.
