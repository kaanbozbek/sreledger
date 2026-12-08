# SRE Ledger UI

![Reliability overview](../screenshots/ui/reliability.png)

Web UI for the SRE Ledger platform. It reads everything from the portal API (`/api/reliability/*` and the Backstage catalog); it has no database and no sample data of its own.

| Page | Shows |
|---|---|
| Catalog | Every service with owner, tier, score and SLO status; add, edit and delete services |
| Reliability | Score, coverage and measured availability per service, open gates, score history |
| Service | Every check with status, evidence, source, evaluation time, reason and fix |
| Dependencies | Graph from catalog `dependsOn` |
| Insights | Checks failing across services |
| Chaos | Demo Chaos Lab; a read-only notice in own environments |
| Setup | Mode, integrations, configuration issues (file, field, value), profiles |

More screenshots are in the [main README](../README.md#screenshots).

## Run

`scripts/lab.py` builds and starts this UI with Docker Compose (set `SRELEDGER_UI_DIR` to use another checkout):

- demo: `python scripts/lab.py up` → <http://localhost:17080>
- own environment: `python scripts/lab.py own up --env <dir>` → <http://localhost:18080>

## Develop

```sh
npm install
npm run dev          # proxies /api to http://127.0.0.1:17007; set SRELEDGER_PORTAL for another portal
npm run typecheck && npm run lint && npm run build
```

In the container, nginx serves the build and proxies `/api` to the `backstage` service. Sign-in uses the portal's guest provider, which is for local use only.
