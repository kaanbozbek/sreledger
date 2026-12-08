# Fact retrieval and extension points

The workspace uses Backstage 1.54.0 package resolutions from the official release manifest. The published community frontend is 1.5.0, the backend is 3.1.0, JSONFC is 0.10.0 and the node extension library is 2.9.0. Yarn installs from the checked-in lockfile. The portal uses the modern backend system and the frontend PageBlueprint. The native community frontend supplies the Tech Insights page and catalog extensions. A local page implements category normalization and mandatory gates. The separate community maturity package is optional and unused here. These Backstage pages still build, but the product UI is the separate React app in [`ui/`](../ui/), which uses only the backend API. [Upstream backend](https://github.com/backstage/community-plugins/tree/main/workspaces/tech-insights/plugins/tech-insights-backend) · [Release manifest](https://versions.backstage.io/v1/releases/1.54.0/manifest.json)

1. The `tech-insights` module registers `bankingReliability` with `techInsightsFactRetrieversExtensionPoint.addFactRetrievers`. The ID matches its configured scheduler cadence.
2. The handler obtains a service token for Catalog, reads registered Components and Groups, resolves the ownedBy relation and matches the operational contact. The customer team's catalog ownership remains visible even when the service lacks its operational contact.
3. For allowlisted components the handler calls a private collector. It checks the service endpoints, current structured log event, effective SLO, loaded Prometheus alert rules, PromQL values, mounted Compose manifest and runbook. The coordinator records measured local experiments in PostgreSQL.
4. The retriever emits one row per entity. Its schema includes individual integers plus a serialized evidence envelope. Each native JSON rule refers to the same retriever ID. The backend retains each row alongside its version and timestamp.
5. The persistence extension delegates storage to Tech Insights, then evaluates the committed batch with the published JSON rules factory. A batch-scoped fact lookup prevents a concurrent collection or backward clock correction from changing the rule inputs. The extension writes the weighted observations for the batch in one PostgreSQL insert. A unique service/timestamp key makes projection writes idempotent, and a database revision orders history. The standard Tech Insights API and scorecards continue to use the native fact store. Manual refresh invokes the same collection and storage path before responding. Concurrent manual refresh requests share the in-flight collection.

Since the platform generalization the retriever asks the read-only collector (`reliability/service.py`) for every catalog Component that has a `reliability.yaml`; the demo services reach the original collector through the `demo` adapter. For new evidence types follow [EXTENDING.md](EXTENDING.md). To add a check, update the metadata and category weights, emit its evidence in the collector or Catalog handler, bump the retriever schema version, and add its matching JSONFC rule. Extend the scoring and collection tests whenever the change adds new status behavior. Compare the native response against the weighted detail for a registered component.

| Question | Source |
|---|---|
| Is the service currently healthy? | Direct HTTP probe |
| Is traffic succeeding? | Prometheus samples of the business outcome window, cumulative request counters and latency histograms |
| Is a control configured? | Effective policy, catalog record or deployment manifest |
| Did timeout handling preserve acceptance? | Real requests during a controlled synthetic fault |
| Did the process clean up before restart? | Previous boot ID recorded by the shutdown hook and observed by the new boot |

## Extension roadmap

The next steps are a pluggable evidence-retention policy, asynchronous collection budgets for much larger catalogs and production authentication with team-scoped experiment permissions. Optional enterprise integrations would need their own credentials, adapters and validation.

| Candidate | Proposed evidence |
|---|---|
| Red Hat OpenShift | Read Deployment conditions, resource constraints, probes and rollout events via a read-only service account |
| Dynatrace or IBM Instana | Map catalog service identities to observed service availability and latency |
| Splunk | Query structured event coverage and recovery evidence from a saved search |
| Gremlin or Steadybit | Import timestamped, target-scoped experiment verdicts and reports |

These are design proposals. The validated data path uses the local open-source stack.
