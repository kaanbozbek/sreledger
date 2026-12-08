# Reliability scoring

This page describes the `banking-demo` scoring profile used by the packaged demo. Other environments choose their own checks, weights, gates, bands and expiry in a versioned `ScoringProfile` ([configuration reference](CONFIGURATION.md#scoring-profile)); the formulas below apply to every profile, with the profile's own weights and gates. Windows and freshness limits for own environments come from `reliability.yaml` and `platform.yaml`.

The score expresses demonstrated engineering maturity on a 100-point scale. Availability measures successful business responses over a stated time window. The two values answer different questions.

| Category | Points | Individual checks and points |
|---|---:|---|
| Observability | 25 | Prometheus endpoint 3, Healthy scrape target 3, Request rate 3, Error fraction 3, Latency histogram 4, Structured request logs 4, Loaded alert rule 5 |
| Availability and SLO | 25 | Defined availability objective 5, Measurable availability 4, Availability meets objective 8, Calculated error budget 4, Liveness endpoint 4 |
| Resilience | 20 | Bounded dependency timeout 4, Observed retry 3, Observed open circuit 4, Latency experiment 4, Dependency outage experiment 5 |
| Production Readiness | 15 | Readiness endpoint 4, Container resource limits 4, Automated liveness probe 3, Graceful shutdown observed 4 |
| Ownership and Documentation | 10 | Operational owner 4, Recovery runbook 3, Documented dependencies 2, Declared criticality 1 |
| Recovery Readiness | 5 | Recovery time objective 1, Recovery point objective 1, Recovery procedure 1, Observed restart recovery 2 |

For category (c), let A be the sum of applicable check weights, P the weight of PASS checks and K the weight of PASS and FAIL checks. The category earns `category weight × P/A`. Its coverage contribution is `category weight × K/A`. Sum contributions over categories and divide each sum by the sum of included category weights, then multiply by 100. A category with zero applicable checks is omitted. An entirely unassessed service earns zero points and zero coverage. An unassessed check stays in A.

- **PASS** requires a fresh observation and a successful native JSON rule.
- **FAIL** records an observed violation, including a missing endpoint returning 404.
- **UNKNOWN** means an observation or rule result is absent, stale or inconclusive. For example, a failed scrape or an empty rate query prevents the SLI from earning credit.
- **N/A** requires explicit evidence. Here an RPO exemption is documented in the operational profile for synthetic, stateless responses. Removing the RPO value without justification fails the documentation check.

Gold requires an unrounded score of at least 90 and a pass on operational ownership, SLO definition, SLO attainment, dependency timeout, circuit breaker, latency experiment and outage experiment. A missed gate caps maturity at Silver. Silver begins at 75, Bronze at 50 and Critical below 50. Scores display to one decimal place. A gate cap preserves the numeric score so an engineer can see both the earned points and the blocking condition.

A scrape older than 20 seconds is unusable. Events for the structured logging check must be observed within 30 seconds. An assessment expires after 150 seconds. Experiment evidence expires after 24 hours and the latest trial of each type takes precedence. Failed trials require a new, successful trial to clear. Health, readiness, SLO and error-budget facts recover after new measurements arrive. An RTO must be a positive deadline. The RPO exemption applies only to the stated stateless design.

Each instrumented service accumulates accepted requests, failures and latency bucket counts in at most 120 one-second bins. The window advances on the host's monotonic clock and starts empty on process restart. Prometheus scrapes the actual counts, elapsed observation time and a monotonic heartbeat. For a scorecard, the collector queries the last completed target scrape and requires a heartbeat no older than 20 seconds on the shared Compose kernel. Zero requests leave the SLI unknown. Budget consumed equals error fraction divided by one minus the objective. A value above 100% means the service exhausted its budget within the demo window. Longer Grafana windows use rates of cumulative counters. [Window implementation](../services/window.py) ? [Recording rules](../infrastructure/prometheus/rules.yml)

The default JSON checker evaluates numerical facts against one. The extension translates the stored evidence quality into UNKNOWN or N/A and consumes the engine result for eligible observations. Native boolean scorecards therefore show fewer status distinctions than the weighted page. [Check metadata](../reliability/rules/checks.json) · [Native rules](../backstage/rules.yaml) · [Scoring implementation](../backstage/packages/backend/src/model.ts)
