# External Prometheus, Grafana and PostgreSQL

All three are optional in own mode. The portal opens without any of them and shows on the **Environment** page which checks a missing integration affects.

| Feature | Needs | Tested here |
|---|---|---|
| Catalog, owner and dependencies | Nothing beyond the portal | Yes, acceptance test |
| Health, readiness, metrics endpoint, OpenAPI | `spec.endpoints` and `spec.network.allow` | Yes, acceptance test |
| Request rate, errors, latency, availability, error budget, alert rule | Prometheus | Yes, a separate Prometheus container on another Compose network, cut and restored during the acceptance test |
| Prometheus with bearer token | `bearerToken: ${VAR}` | Header sent and kept out of logs and API responses (acceptance test). Not tested against a Prometheus that enforces auth |
| Dashboard links | Grafana `url` and `serviceLink`, or `spec.dashboard` | Demo only (bundled Grafana) |
| Assessment history | PostgreSQL | Bundled container in both modes. External server: configuration documented, not tested |
| Experiments | Demo Chaos Lab | Demo only; disabled in own mode |

## Prometheus

```yaml
# platform.yaml
spec:
  network:
    allow: [10.20.0.0/16]
  integrations:
    prometheus:
      url: https://prometheus.monitoring.internal
      bearerToken: ${PROMETHEUS_BEARER_TOKEN}
      timeoutSeconds: 3
      maxStalenessSeconds: 60
```

The collector calls `/api/v1/query`, `/api/v1/rules` and `/-/ready`. It needs read access only. Each service needs a `spec.prometheus.selector` that picks its series, and queries that aggregate to one series. Freshness uses `time() - timestamp(up{selector})` evaluated by Prometheus, so clock skew between hosts does not matter.

## Grafana

```yaml
spec:
  integrations:
    grafana:
      url: https://grafana.internal
      serviceLink: "{url}/d/service-overview?var-service={service}"
```

Grafana is used for links only. A per-service `spec.dashboard` URL wins over the template.

## PostgreSQL

Leave `POSTGRES_HOST` unset to use the bundled container (Compose profile `bundled-db`, volume `sreledger-<env>_db`). For an external server, set in the environment's `.env`:

```sh
POSTGRES_HOST=db.internal
POSTGRES_PORT=5432
POSTGRES_USER=sreledger
POSTGRES_PASSWORD=...
```

`lab.py own up` then skips the bundled container. The user needs `CREATEDB`, because Backstage creates one database per plugin (`backstage_plugin_catalog`, `backstage_plugin_tech-insights`, `backstage_plugin_reliability` and others). Assessment history lives in `lab_weighted_assessments` inside the Tech Insights database.

## Reaching services from Docker

The collector runs in a container. To reach:

- **another Compose project on the same host:** set `SRELEDGER_NETWORK` to that project's network name in `.env`;
- **services on your LAN or VPN:** allow their CIDR; Docker Desktop routes outbound traffic through the host;
- **a service on the host itself:** allow `host.docker.internal:<port>` (Docker Desktop) and use that name in URLs.
