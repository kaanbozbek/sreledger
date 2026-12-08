# Configuration reference

Three versioned file kinds, all `apiVersion: sreledger.dev/v1alpha1`. The collector validates them on every change and reports each problem with file, field, value and message on the **Environment** page, in `lab.py own validate` and in the collector log. A service with an error is not assessed until the file is fixed. Unknown fields are errors, so typos do not pass silently.

Credentials never go in YAML. Write `${NAME}` and put the value in the environment's `.env`, or inject it as a container secret. `${NAME:-default}` supplies a default. `bearerToken` refuses literal values. Secret values never appear in evidence, logs, issues or API responses.

## Platform (`platform.yaml`)

| Field | Required | Default | Meaning |
|---|---|---|---|
| `metadata.name` | no | directory name | Environment name; also names the Compose project `sreledger-<name>` |
| `spec.mode` | no | `own` | `own` is read-only. `demo` is only for the packaged banking lab |
| `spec.services` | yes | — | Globs, relative to this file, of `ServiceReliability` files. Files may hold several documents |
| `spec.profiles` | no | `[]` | Globs of extra `ScoringProfile` files. Built-in profiles are always available |
| `spec.network.allow` | no | `[]` | Destinations the collector may call: `host`, `host:port`, `[v6]:port`, `CIDR`. Empty means no endpoint is probed |
| `spec.integrations.prometheus.url` | no | — | Prometheus base URL. Without it telemetry checks are Unknown |
| `spec.integrations.prometheus.bearerToken` | no | — | Must be an env reference, e.g. `${PROMETHEUS_BEARER_TOKEN}` |
| `spec.integrations.prometheus.timeoutSeconds` | no | `3` | Per-query timeout |
| `spec.integrations.prometheus.maxStalenessSeconds` | no | `60` | Oldest acceptable scrape, judged by Prometheus' own clock |
| `spec.integrations.grafana.url` | no | — | Used for links only; no check depends on Grafana |
| `spec.integrations.grafana.serviceLink` | no | — | Template with `{url}` and `{service}` for per-service dashboard links |
| `spec.integrations.chaos.controlUrl` | demo only | — | Refused in `own` mode |
| `spec.management.enabled` | no | `true` | Lets the UI's service form write files in this directory. Set `false` for shared installations; mounting the directory read-only has the same effect |

`network.managed.yaml`, next to `platform.yaml`, holds destinations approved in the service form (`allow: [host:port, ...]`). Its rules are added to `spec.network.allow` and pass the same checks; edit or delete entries by hand at any time.

Network rules: cloud metadata and link-local addresses (`169.254.0.0/16`, `fd00:ec2::254`, `100.100.100.200`), multicast and unspecified addresses are always refused, even inside an allowed CIDR. Loopback is refused unless a rule names it. A rule for all addresses (`/0`) is refused. Every address a hostname resolves to must be allowed. Redirects are not followed and responses are size-capped.

## Service (`services/<name>/reliability.yaml`)

Identity, owner, system and dependencies come from the Backstage `catalog-info.yaml` Component with the same name. Do not repeat them here.

| Field | Required | Default | Meaning |
|---|---|---|---|
| `metadata.name` | yes | — | Equals the catalog Component name |
| `spec.profile` | yes | — | A ScoringProfile id, e.g. `service-basics` |
| `spec.adapter` | no | `generic` | `demo` is reserved for the packaged lab |
| `spec.criticality` | no | — | `tier-1`, `tier-2` or `tier-3`. Falls back to the `sreledger.dev/criticality` catalog annotation |
| `spec.onCall` | no | — | Group name of the operating team. When set, the owner check also requires it to match the catalog owner |
| `spec.endpoints.health` | no | — | Liveness URL. A 2xx answer passes |
| `spec.endpoints.ready` | no | — | Readiness URL |
| `spec.endpoints.metrics` | no | — | Prometheus exposition URL. Must contain `# TYPE` or `# HELP` |
| `spec.endpoints.openapi` | no | — | OpenAPI JSON with at least one path |
| `spec.runbook` | no | — | Path inside the environment directory, or an allowed URL. Checked for content, a `Recovery` heading and mentions of each catalog dependency |
| `spec.dashboard` | no | Grafana `serviceLink` | Link shown on the service page |
| `spec.slo.availability` | no | — | Objective as a fraction, `0 < x < 1`, e.g. `0.995` |
| `spec.slo.window` | no | `5m` | Prometheus duration, `1m` to `30d` |
| `spec.prometheus.selector` | no | — | Label matchers without braces, e.g. `job="shipping-api",env="prod"` |
| `spec.prometheus.requests` | no | `sum(rate(http_requests_total{$selector}[$window]))` | Must aggregate to one series and use `$selector` |
| `spec.prometheus.errors` | no | `sum(rate(http_requests_total{$selector,code=~"5.."}[$window]))` | An empty result with traffic counts as zero errors |
| `spec.prometheus.latencyP95` | no | `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{$selector}[$window])))` | Seconds |
| `spec.prometheus.alertLabel` | no | `service` | An alerting rule whose label of this name equals the service name satisfies the alert check |
| `spec.resilience.timeoutMs` | no | — | Declared dependency timeout, 1 to 600000 |
| `spec.recovery.rtoSeconds` | no | — | Positive recovery time objective |
| `spec.recovery.rpo` | no | — | Recovery point objective. `"N/A: <reason>"` marks the check N/A with that reason |

A declared value is reported with source `configuration`; a measured one names its source (`runtime HTTP`, `Prometheus`, `documentation`). A missing declaration fails its check; a missing integration leaves the check Unknown.

## Scoring profile

Profiles choose checks, weights, gates and bands. Two are built in: [banking-demo](../reliability/profiles/banking-demo.yaml) (the 29 original checks) and [service-basics](../reliability/profiles/service-basics.yaml) (no experiments, deployment manifests or logs). Add your own with `spec.profiles`.

```yaml
apiVersion: sreledger.dev/v1alpha1
kind: ScoringProfile
metadata: { name: payments-strict, version: 1.0.0, description: Stricter gates for tier-1 }
spec:
  maxAgeSeconds: 150                       # older assessments earn nothing
  bands: { gold: 95, silver: 80, bronze: 60 }
  gates: [owner, slo, objective, alert]    # Gold needs all of them to pass
  checks:
    - { id: health, weight: 5 }
    - { id: objective, weight: 10 }
```

| Field | Required | Default | Rule |
|---|---|---|---|
| `metadata.name`, `metadata.version` | yes | — | Version is `MAJOR.MINOR.PATCH`; bump it when weights or gates change |
| `spec.checks[].id` | yes | — | A check from [checks.json](../reliability/rules/checks.json) |
| `spec.checks[].weight` | yes | — | 1 to 100. Categories come from the check |
| `spec.gates` | no | `[]` | Subset of the profile's checks |
| `spec.bands` | no | `90/75/50` | gold > silver > bronze |
| `spec.maxAgeSeconds` | no | `150` | 30 to 3600 |

Each assessment stores the profile snapshot it was scored with, so changing a profile never changes the meaning of history. Rows written before profiles existed keep the `banking-demo 1.0.0` meaning.

## Checks and integrations

| Check ids | Integration | Without it |
|---|---|---|
| `health`, `ready`, `metrics` | Runtime HTTP (`spec.endpoints`, `spec.network.allow`) | Unknown: endpoint not declared, or blocked by policy |
| `scrape`, `rate`, `errors`, `histogram`, `sli`, `objective`, `budget`, `alert` | Prometheus | Unknown: integration not configured or unreachable; availability shows "—" |
| `slo`, `timeout`, `rto`, `rpo` | Declared in `reliability.yaml` | Fail: value not declared |
| `runbook`, `procedure`, `dependencies` | Runbook file or URL plus catalog `dependsOn` | Fail: no runbook |
| `apiSpec` | OpenAPI endpoint | Unknown: endpoint not declared |
| `owner`, `criticality` | Backstage catalog | Fail: owner group not registered |
| `latencyTest`, `failureTest`, `retry`, `breaker`, `shutdown`, `recovery` | Demo Chaos Lab | Unknown in own mode; leave them out of your profile |
| `resources`, `healthcheck` | Demo deployment manifest | Unknown in own mode |
| `logs` | Demo log sampling | Unknown in own mode |

## Environment variables (`.env`)

| Variable | Default | Used by |
|---|---|---|
| `POSTGRES_PASSWORD` | generated by `own init` | Bundled PostgreSQL and portal |
| `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER` | bundled container | Set `POSTGRES_HOST` to use an external server; the user needs `CREATEDB` |
| `PORTAL_PORT`, `UI_PORT` | `18007`, `18080` | Ports on 127.0.0.1 |
| `ORGANIZATION_NAME` | `My organization` | Portal header |
| `SRELEDGER_NETWORK` | — | Existing Docker network the collector joins |
| anything referenced as `${NAME}` | — | Collector |
