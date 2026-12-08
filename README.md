# SRE Ledger

A reliability standards platform built on Backstage. Register a service in the catalog, say where its health endpoint and Prometheus metrics are, pick a scoring profile, and get an assessment that shows which checks pass, which fail and which have no evidence, with the source and time of each observation. Score, evidence coverage and measured availability are reported separately, and every assessment keeps the profile version it was scored with.

It ships with a complete banking demo (six services, traffic, Prometheus, Grafana and a Chaos Lab) and runs read-only against your own services without any of that.

![SRE Ledger reliability overview: maturity distribution, mean score, SLOs met, evidence coverage and the services table](screenshots/ui/reliability.png)

## Run the demo

```sh
python scripts/lab.py up
```

Open <http://localhost:17080>. That is the SRE Ledger UI (source in [`ui/`](ui/)); everything is done there. [More about the demo](#about-the-banking-demo)

## Connect my own service

```sh
python scripts/lab.py own init --env environments/acme
# edit environments/acme/platform.yaml, then add services/<name>/catalog-info.yaml and reliability.yaml
python scripts/lab.py own validate --env environments/acme
python scripts/lab.py own up --env environments/acme
```

Open <http://localhost:18080>. Own mode starts no banking services, no load generator and no Chaos Lab, and is read-only. Prometheus, Grafana and an external PostgreSQL are optional; without them the UI still opens and shows which checks each missing integration affects.

Try it first with the bundled non-banking example:

```sh
docker compose -f examples/shipping-api/compose.yaml up -d --build
python scripts/lab.py own up --env examples/shipping-api/environment
```

| Guide | Contents |
|---|---|
| [First service](docs/FIRST_SERVICE.md) | End to end, from an empty directory to an assessment |
| [Configuration](docs/CONFIGURATION.md) | Every field with required, optional and default values; check-to-integration table |
| [Integrations](docs/INTEGRATIONS.md) | External Prometheus, Grafana and PostgreSQL, and what was tested |
| [Extending](docs/EXTENDING.md) | Configuring a supported check versus writing an adapter |
| [Security](docs/SECURITY.md) | Read-only model, network policy, secrets, steps for shared deployments |
| [Migration](docs/MIGRATION.md) | Demo assumptions that were generalized, and upgrade notes |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Common symptoms and fixes |
| [Contributing](CONTRIBUTING.md) | Tests and conventions |

An unconfigured installation uses guest sign-in and is not production-ready. Read [Security](docs/SECURITY.md#shared-deployments) before sharing one.

## Screenshots

The UI in [`ui/`](ui/) reads everything from the Backstage backend API; it has no sample data of its own. These captures come from the banking demo, except the own-environment one.

| | |
|---|---|
| ![Service assessment](screenshots/ui/service.png) **Service assessment**: every check with its evidence, source, gate and weight, and what is measured | ![Catalog](screenshots/ui/catalog.png) **Catalog**: owner, tier, maturity and SLO status per service; add, edit or remove services |
| ![Add service form](screenshots/ui/service-form.png) **Add service**: writes `catalog-info.yaml` and `reliability.yaml`, with a read-only connection test | ![Catalog graph](screenshots/ui/graph.png) **Catalog graph**: dependencies from the catalog, with maturity on each node |
| ![Tech Insights](screenshots/ui/insights.png) **Tech Insights**: the checks that fail across services | ![Chaos Lab](screenshots/ui/chaos.png) **Chaos Lab**: bounded experiments against the packaged demo services |
| ![Environment](screenshots/ui/environment.png) **Environment**: mode, integrations and configuration issues with file and field | ![Own environment](screenshots/ui/own-environment.png) **Own environment** (`examples/shipping-api`): read-only, no Chaos Lab, real measurements only |

The layout also works on phones ([390 px](screenshots/ui/mobile-reliability.png)). To refresh these images, start the demo and the shipping example, then run `python scripts/screenshots.py`.

## About the banking demo

An independent, local implementation of a reliability standards program for six synthetic banking services. Backstage owns the catalog and service relationships. Its community Tech Insights backend runs 29 JSON rules against catalog, telemetry, documentation, deployment and experiment evidence. A Backstage extension turns those results into weighted maturity scores, gate decisions and PostgreSQL history.

### Run locally

Install Docker with Compose v2 and Python 3.9 or later. Linux containers are required. On Docker Desktop, allow at least 6 GB of memory for Backstage development and additional headroom for the other services. Reserve at least 20 GB for the first build. Node, the compiler and Python service dependencies install inside the images. The first build downloads public packages and images. The running demo uses local services.

```sh
python scripts/lab.py up
python scripts/lab.py test
```

Open the UI at <http://localhost:17080>. The first catalog ingestion and scheduled evaluation take about one to two minutes. The Chaos Lab coordinator runs 18 short experiments on its own (about three minutes after startup, then again whenever a result is older than 12 hours) so resilience and recovery checks always have current evidence. Set `LAB_AUTO_EXPERIMENTS=0` in `.env` to turn that off and run `python scripts/lab.py chaos` by hand instead. Scores change as measurements arrive. Missing instrumentation and failed trials are intentional. [Open SRE Ledger](http://localhost:17080) · [Grafana](http://localhost:13001/d/bank-platform) · [Prometheus targets](http://localhost:19090/targets)

| Command | Effect |
|---|---|
| `make up` | Build both lab images, start Compose, wait for startup |
| `make status`, `make logs` | Show container status or follow recent logs |
| `make chaos` | Rerun the baseline experiments for all six services now |
| `make test` | Run portal lint, type checks, unit tests and API smoke tests |
| `make demo` | Gather baseline trials and test the payment degradation/recovery loop |
| `make down` | Stop the project and preserve its named data volumes |
| `make reset` | Prompt before deleting the project's containers and named volumes |

Each Make target also works as `python scripts/lab.py <command>`. Use `python3` on systems that install Python under that name. Copy `.env.example` to `.env` to override local settings before first boot. The data volume initializes PostgreSQL credentials on first creation.

### Architecture

```mermaid
flowchart LR
  UI[SRE Ledger UI] --> API[Backstage backend API]
  API --> Catalog[Software Catalog]
  API --> Scores[Reliability backend]
  Scores --> TI[Tech Insights + JSON rules]
  TI --> Retriever[Banking fact retriever]
  Retriever --> Catalog
  Retriever --> Collector[Private evidence collector]
  Collector --> Prom[Prometheus]
  Collector --> Services[Six FastAPI services]
  Collector --> Files[Service profiles / runbooks / Compose]
  Traffic[Paced load generator] --> Services
  Prom --> Services
  Grafana[Five Grafana dashboards] --> Prom
  Scores --> Chaos[Bounded experiment coordinator]
  Chaos --> Services
  TI --> PG[(PostgreSQL)]
  Scores --> PG
  Chaos --> PG
```

Backstage runs only as the backend: catalog, sign-in, Tech Insights and the reliability API that the UI calls through `/api`. The catalog describes a banking domain, a system, six teams, business APIs, dependency edges and a synthetic clearing resource. Each service runs an independent process from a shared image and loads its own checked-in profile. Each business request calls a downstream lookup. Successful deferral returns HTTP 202. For this stateless demo the availability SLI counts an accepted response as successful. Settlement completion would require a separate SLI.

### Using the UI

Everything runs from the SRE Ledger UI at <http://localhost:17080>. It signs in as guest by itself.

- **Reliability** shows maturity, SLO compliance, evidence coverage and measured availability per service. Select a service for every check with its evidence, source, gate, weight and score history; **Reassess** runs an evaluation now.
- **Catalog** lists owner, tier, maturity and SLO status, and adds, edits or removes services. A lab service can be switched to plain Prometheus measurement and back.
- **Catalog Graph** draws the `dependsOn` relations with maturity on each node. **Tech Insights** lists the checks that fail across services.
- **Chaos Lab** runs bounded latency, downstream refusal, HTTP 500, load and restart scenarios and keeps their history. **Stop experiment** clears active faults; **Restore service defaults** resets behavior without touching assessment history.
- **Environment** shows the mode, integrations and configuration issues with file and field.
- **Grafana** provisions Platform Reliability Overview, Individual Service Health, SLO and Error Budget, Chaos Experiment Analysis and Dependency Performance. Select services in the dashboard variable. The short demo window is two minutes. Longer-window panels require sufficient accumulated samples.

### Storage and timing

A five-second scrape and recording cadence feeds a one-minute Tech Insights collection. After Tech Insights commits a fact batch to PostgreSQL, the extension evaluates that exact batch with the community JSONFC factory and its real fact schema. Each service snapshot contains the original observation timestamp, native rule results, evidence and a PostgreSQL revision number. The UI refreshes every 30 seconds (every two seconds on the Chaos Lab page). Revisions preserve assessment order across host clock corrections. The live process uses a monotonic timer for assessment expiry, and a restarted process checks the stored timestamp until a new observation arrives.

Tech Insights retains seven days of facts. The extension keeps weighted history across portal restarts and returns the most recent 120 assessments per service. Prometheus retains 32 days.

### Reproduce the validation

```sh
python scripts/lab.py test
python tests/controls.py
python tests/feedback.py
python tests/persistence.py
python tests/acceptance_own.py   # own mode with shipping-api, isolated projects and volumes
```

Run the integration scripts sequentially. The feedback test needs healthy traffic and a populated baseline. It injects HTTP 500s, waits for the SLO check to fail and verifies that the restored score and degraded point coexist in history. The persistence script restarts only this project's portal. Optional browser QA uses Playwright and a local Chromium browser. Set `LAB_BROWSER_CHANNEL=msedge` or `chrome` for an installed browser, then run `python tests/browser.py`. [Validation record](IMPLEMENTATION_STATUS.md)

## Engineering notes

[Scoring and gates](docs/SCORING.md) · [Extending the retriever](docs/ENGINEERING.md) · [Chaos scenarios](docs/EXPERIMENTS.md) · [Troubleshooting and operating boundaries](docs/OPERATIONS.md) · [Optional Kind deployment](infrastructure/kubernetes/README.md) · [Three-minute demo](DEMO.md)

Original project code uses the MIT license. Dependencies retain their respective licenses. Backstage and the community plugins are separate upstream projects. Spotify Soundcheck inspired the assessment workflow. This independent lab uses open-source components and has no Spotify affiliation. [Project license](LICENSE) · [Backstage installation](https://backstage.io/docs/getting-started/) · [Tech Insights workspace](https://github.com/backstage/community-plugins/tree/main/workspaces/tech-insights)
