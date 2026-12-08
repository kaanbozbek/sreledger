# Connect your first service

This guide takes you from nothing to a first assessment of one of your own services. You need Docker with Compose v2 and Python 3.9 or later. Your service does not need to change. If it exposes nothing, SRE Ledger still opens and tells you which checks lack evidence.

Every command below was run on the `examples/shipping-api` environment. That example uses no banking image, no `bank_*` metrics, no `/internal/evidence` endpoint and no Chaos Lab.

## 1. Create an environment directory

```sh
python scripts/lab.py own init --env environments/acme
```

This copies [environments/template](../environments/template) and writes `.env` with a generated database password. Keep the directory under version control if you like, but never commit `.env`.

```
environments/acme/
  platform.yaml          # mode, network policy, integrations
  .env                   # secrets and ports (not committed)
  catalog/teams.yaml     # your Groups and Systems
  services/<name>/       # one folder per service
    catalog-info.yaml    # Backstage identity: owner, system, dependsOn
    reliability.yaml     # what SRE Ledger measures
    RUNBOOK.md           # optional, checked for a Recovery section
```

## 2. Tell SRE Ledger what it may reach

Edit `platform.yaml`. The collector only calls destinations listed in `spec.network.allow`.

```yaml
spec:
  mode: own
  services: [services/*/reliability.yaml]
  network:
    allow:
      - 10.20.0.0/16              # a subnet
      - payments.internal:8443    # one host and port
  integrations:
    prometheus:
      url: https://prometheus.internal
      bearerToken: ${PROMETHEUS_BEARER_TOKEN}   # value lives in .env
```

Prometheus is optional. Without it, the telemetry checks stay **Unknown** with the reason "Prometheus integration is not configured", the score and coverage drop, and nothing passes by default.

When SRE Ledger runs in Docker and your services run in another Compose project on the same machine, set `SRELEDGER_NETWORK=<that project's network>` in `.env`. The collector joins that network and reaches services by name.

## 3. Describe the owner in the catalog

`catalog/teams.yaml` holds Backstage `Group` and `System` entities. The service owner must be one of these groups.

```yaml
apiVersion: backstage.io/v1alpha1
kind: Group
metadata: { name: shipping-team }
spec: { type: team, children: [] }
```

## 4. Add the service

### From the UI (recommended)

Start the environment (step 5), open <http://localhost:18080>, go to **Catalog** and select **Add service**. The form asks for the name, owner team (pick one or create it), system, dependencies, endpoints, the availability target, Prometheus queries, recovery targets and a runbook.

- **Test connection** validates the draft with the same loader as hand-written files and runs one real, read-only assessment without saving.
- If an endpoint's host is not in the network policy yet, the test lists it with a checkbox. Ticking it approves that one `host:port`; it is saved to `network.managed.yaml`. Cloud metadata and link-local addresses are always refused.
- **Add service** writes the files shown below into `services/<name>/`, and `catalog/team-<name>.yaml` for a new team. The page waits until the catalog has read them and the first assessment exists, then opens the service.
- Services stored in `services/<name>/` can be edited and removed from the Catalog table. Removing moves the folder to `.trash/`.

The form is a convenience, not a different format: the result is the same YAML as the hand-written example below. To turn it off for a shared installation, set `spec.management.enabled: false` in `platform.yaml` or mount the environment read-only.

### As files

`services/shipping-api/catalog-info.yaml` is a normal Backstage Component. Identity, owner, system and dependencies live here only.

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata: { name: shipping-api }
spec:
  type: service
  lifecycle: production
  owner: shipping-team
  system: logistics
  dependsOn: ['resource:carrier-gateway']
```

`services/shipping-api/reliability.yaml` says what to measure. Every field except `metadata.name` and `spec.profile` is optional.

```yaml
apiVersion: sreledger.dev/v1alpha1
kind: ServiceReliability
metadata: { name: shipping-api }        # same name as the Component
spec:
  profile: service-basics
  criticality: tier-2
  endpoints:
    health: http://shipping-api:8080/healthz
    ready: http://shipping-api:8080/readyz
    metrics: http://shipping-api:8080/metrics
  runbook: RUNBOOK.md
  slo: { availability: 0.995, window: 28d }
  prometheus:
    selector: job="shipping-api"
    requests: sum(rate(shipping_http_requests_total{$selector}[$window]))
    errors: sum(rate(shipping_http_requests_total{$selector,code=~"5.."}[$window]))
```

If your metrics follow the common `http_requests_total` and `http_request_duration_seconds` names, leave out the three queries. [All fields and defaults](CONFIGURATION.md)

## 5. Validate and start

```sh
python scripts/lab.py own validate --env environments/acme
python scripts/lab.py own up --env environments/acme
```

`validate` prints each problem as file, field, value and message, for example:

```
ERROR environment/services/shipping-api/reliability.yaml: spec.slo.availability = 1.5: must be a fraction between 0 and 1, e.g. 0.995
```

`up` starts PostgreSQL, the portal, the read-only collector and, when the [sreledger](https://github.com/kaanbozbek/sreledger) UI is checked out next to this repository, the UI. The Compose project is named `sreledger-<metadata.name>`, so each environment has its own volumes.

- Portal: <http://localhost:18007/reliability> (select **Enter** on the Guest card)
- UI: <http://localhost:18080>

The first assessment appears within about a minute. Select **Reassess** to run one now.

## 6. Read the result

The service page shows three separate numbers:

- **Score**: weighted points from checks that passed on fresh evidence.
- **Coverage**: how much of the profile's weight has evidence at all. Unknown checks lower it.
- **Availability**: the success ratio measured from real traffic in Prometheus over the SLO window, or "—" when there is no fresh data.

Each check shows its status (Pass, Fail, Unknown, N/A), evidence, source, evaluation time, reason and how to fix it. **What is measured** lists each integration and why one is missing.

## 7. Add more services

Copy a service folder, change the names and URLs, and the portal picks it up within about a minute. No restart, no code change. The acceptance test does exactly this with `examples/shipping-api/extra/label-printer`.

## Try the example first

```sh
docker compose -f examples/shipping-api/compose.yaml up -d --build
python scripts/lab.py own up --env examples/shipping-api/environment
```

The first command starts a stand-in for "your infrastructure": shipping-api, a traffic generator and a Prometheus with one alert rule. The second starts SRE Ledger against it. Stop them with `python scripts/lab.py own down --env examples/shipping-api/environment` and `docker compose -f examples/shipping-api/compose.yaml down`.
