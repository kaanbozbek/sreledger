from urllib.parse import urlencode

from client import BASE, GRAFANA, NAMES, PROM, api, http, until


def main():
    http(BASE + "/.backstage/health/v1/readiness")
    catalog = api("catalog/entities?filter=kind=component")
    assert {e["metadata"]["name"] for e in catalog} == NAMES
    assert all(any(r["type"] == "ownedBy" for r in e["relations"]) for e in catalog)
    registered = api("tech-insights/fact-schemas")
    assert "bankingReliability" in str(registered)
    assert len(api("tech-insights/checks")) >= 29  # 29 demo checks plus any added adapters (apiSpec)
    instrumented = NAMES - {"legacy-integration-service"}

    def scrape_targets_ready():
        targets = [
            t for t in http(PROM + "/api/v1/targets")["data"]["activeTargets"]
            if t["labels"]["job"] == "synthetic-bank"
        ]
        return {t["labels"]["service"] for t in targets} == NAMES and {
            t["labels"]["service"] for t in targets if t["health"] == "up"
        } == instrumented

    until(scrape_targets_ready)
    query = "/api/v1/query?" + urlencode({"query": "bank:demo_rps > 0"})

    def services_with_traffic(base):
        vector = http(base + query)["data"]["result"]
        return {v["metric"]["service"] for v in vector}

    until(lambda: services_with_traffic(PROM) == instrumented)
    dashboards = http(GRAFANA + "/api/search?type=dash-db")
    until(lambda: services_with_traffic(GRAFANA + "/api/datasources/proxy/uid/lab-prom") == instrumented)
    assert {d["uid"] for d in dashboards} >= {
        "bank-" + k for k in ["platform", "service", "slo", "chaos", "dependency"]
    }
    overview = until(lambda: s if len(s := api("reliability/overview")) == 6 else None)
    assert all(len(s["checks"]) == 29 and s["history"] for s in overview)
    legacy = next(s for s in overview if s["name"] == "legacy-integration-service")
    assert legacy["availability"] is None
    assert len({s["maturity"] for s in overview}) >= 3
    print(
        "PASS catalog, ownership, native fact schema, 29 rules, scrape targets, traffic, dashboards and persisted assessments"
    )
    for s in overview:
        print(s["name"], s["maturity"], s["score"], "coverage", s["coverage"])


if __name__ == "__main__":
    main()
