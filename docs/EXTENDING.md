# Adding checks and adapters

There are two different kinds of change. Most teams only need the first.

## Configure a supported check (no code)

Everything in the [check catalog](../reliability/rules/checks.json) that has an adapter can be switched on, weighted and gated per team:

1. Write a `ScoringProfile` (see [CONFIGURATION.md](CONFIGURATION.md#scoring-profile)) with the checks, weights, gates and bands you want.
2. Reference it from `platform.yaml` under `spec.profiles` and from each service's `spec.profile`.
3. Give the check its inputs in `reliability.yaml`: an endpoint, a PromQL query, a declared value or a runbook.

The portal shows the profile id and version on every assessment. Bump the version when you change weights or gates. Old assessments keep the snapshot they were scored with.

## Write a new adapter (code)

You need an adapter when the evidence comes from a system SRE Ledger cannot read yet, such as a deployment API, a log platform or an incident tool. The `apiSpec` check was added this way as a worked example. It took four pieces, and every new adapter needs the same four:

| Piece | File | What it does |
|---|---|---|
| Adapter module | [reliability/adapters/openapi.py](../reliability/adapters/openapi.py) | `PROVIDES` lists check ids; `unavailable(ctx)` returns a reason when its input is missing; `run(ctx)` records each check |
| Registration | [reliability/adapters/\_\_init\_\_.py](../reliability/adapters/__init__.py) | One `Adapter(...)` entry in `REGISTRY` with an id and label for the "What is measured" panel |
| Check definition | [reliability/rules/checks.json](../reliability/rules/checks.json) | id, name, category, description, remediation and a default weight |
| Tech Insights rule | [backstage/rules.yaml](../backstage/rules.yaml) | The JSON rules engine check over the same fact; Tech Insights stays the evaluation engine |

Inside `run`, call `ctx.record(check_id, value, evidence, source, reason)`:

- `True` / `False` give Pass / Fail from a real observation.
- `None` gives Unknown and requires a reason. Use it when the source failed, timed out or returned nothing usable. Unknown earns no points and lowers coverage.
- `"N/A"` gives N/A and requires the declared justification.

Use `ctx.fetch(url, limit=...)` for HTTP. It applies the network policy, refuses metadata and link-local addresses, follows no redirects and caps the response size. Use `ctx.redact(url)` before putting a URL in evidence so query strings and credentials never reach storage or the browser.

If the check needs a new input field, add it to `ServiceConfig` and `load_service` in [reliability/config.py](../reliability/config.py) with validation that names the file, field and value.

The adapter's tests live in [tests/test_platform.py](../tests/test_platform.py) (`Adapters.test_openapi_*`). They run the real engine against an `httpx.MockTransport`, covering pass, fail and the undeclared-input Unknown case. Run them with:

```sh
python -m unittest tests.test_platform
```

Finally, bump `retriever.version` in [retriever.ts](../backstage/packages/backend/src/retriever.ts) when the fact schema changes, and add the check to a profile.

## Status rules every adapter must keep

- A missing or stale measurement is Unknown, never Pass.
- A missing integration is neither a pass nor an exemption: the check stays in the denominator.
- N/A needs an explicit, written reason from configuration.
- Evidence states what was observed (`GET …/healthz: HTTP 200`), not what was expected.
