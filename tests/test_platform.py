"""Unit tests for the configurable platform: config validation, network policy, adapters."""

import os
import tempfile
import textwrap
import unittest
from pathlib import Path

import httpx

from reliability.config import load_platform
from reliability.engine import evaluate
from reliability.netguard import Guard, parse_rule, static_check

ROOT = Path(__file__).resolve().parents[1]
PROFILES = ROOT / "reliability" / "profiles"
CHECKS = ROOT / "reliability" / "rules" / "checks.json"

PLATFORM = """
apiVersion: sreledger.dev/v1alpha1
kind: Platform
metadata: {{ name: test }}
spec:
  mode: {mode}
  services: [services/*/reliability.yaml]
  network:
    allow: [10.0.0.0/8, "api.internal:8080"]
  integrations:
    prometheus: {{ url: {prom} }}
"""

SERVICE = """
apiVersion: sreledger.dev/v1alpha1
kind: ServiceReliability
metadata: {{ name: {name} }}
spec:
  profile: service-basics
  criticality: tier-2
  endpoints:
    health: http://10.0.0.5:8080/healthz
    ready: http://10.0.0.5:8080/readyz
    metrics: http://10.0.0.5:8080/metrics
    openapi: http://10.0.0.5:8080/openapi.json
  runbook: RUNBOOK.md
  slo: {{ availability: 0.99, window: 5m }}
  prometheus:
    selector: 'job="{name}"'
    requests: sum(rate(shipping_http_requests_total{{$selector}}[$window]))
    errors: sum(rate(shipping_http_requests_total{{$selector,code=~"5.."}}[$window]))
  resilience: {{ timeoutMs: 800 }}
  recovery: {{ rtoSeconds: 120, rpo: "N/A: stateless quotes" }}
"""


class Env:
    def __init__(self, mode="own", prom="http://10.0.0.9:9090", services=None):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        (self.root / "platform.yaml").write_text(PLATFORM.format(mode=mode, prom=prom))
        for name, body in (services if services is not None else {"shipping-api": None}).items():
            d = self.root / "services" / name
            d.mkdir(parents=True)
            (d / "reliability.yaml").write_text(body if body is not None else SERVICE.format(name=name))
            (d / "RUNBOOK.md").write_text("# shipping-api\nDepends on carrier-gateway.\n## Recovery\nRestart.\n")

    def load(self):
        return load_platform(self.root / "platform.yaml", PROFILES, CHECKS)

    def cleanup(self):
        self.dir.cleanup()


class Config(unittest.TestCase):
    def setUp(self):
        self.envs = []

    def tearDown(self):
        for e in self.envs:
            e.cleanup()

    def env(self, **kw):
        e = Env(**kw)
        self.envs.append(e)
        return e

    def test_valid_environment_has_no_issues(self):
        p = self.env().load()
        self.assertEqual([str(i) for i in p.issues], [])
        s = p.services["shipping-api"]
        self.assertEqual((s.slo_target, s.slo_window, s.profile), (0.99, "5m", "service-basics"))
        self.assertEqual(sorted(p.profiles), ["banking-demo", "service-basics"])

    def test_issue_names_file_field_and_value(self):
        bad = SERVICE.format(name="shipping-api").replace("availability: 0.99", "availability: 1.5")
        p = self.env(services={"shipping-api": bad}).load()
        self.assertNotIn("shipping-api", p.services)
        issue = next(i for i in p.issues if i.field == "spec.slo.availability")
        self.assertEqual(issue.file, Path(issue.file).as_posix())
        self.assertTrue(issue.file.endswith("services/shipping-api/reliability.yaml"))
        self.assertEqual(issue.value, 1.5)
        self.assertIn("between 0 and 1", issue.message)

    def test_unknown_profile_bad_selector_and_disallowed_host(self):
        bad = (
            SERVICE.format(name="shipping-api")
            .replace("profile: service-basics", "profile: nope")
            .replace("""selector: 'job="shipping-api"'""", "selector: '{job=\"x\"}'")
            .replace("http://10.0.0.5:8080/healthz", "http://evil.example:80/healthz")
        )
        p = self.env(services={"shipping-api": bad}).load()
        fields = {i.field for i in p.issues}
        self.assertTrue({"spec.profile", "spec.prometheus.selector"} <= fields)
        # A hostname outside the host rules is decided after DNS when CIDR rules exist.
        self.assertNotIn("spec.endpoints.health", fields)

    def test_literal_token_rejected_and_never_echoed(self):
        e = self.env()
        text = (e.root / "platform.yaml").read_text()
        (e.root / "platform.yaml").write_text(
            text.replace("prometheus: { url: http://10.0.0.9:9090 }",
                         "prometheus: { url: http://10.0.0.9:9090, bearerToken: hunter2-secret }")
        )
        p = e.load()
        issue = next(i for i in p.issues if i.field.endswith("bearerToken"))
        self.assertNotIn("hunter2", str(issue))

    def test_env_reference_supplies_secret_without_issue(self):
        e = self.env()
        text = (e.root / "platform.yaml").read_text()
        (e.root / "platform.yaml").write_text(
            text.replace("prometheus: { url: http://10.0.0.9:9090 }",
                         "prometheus: { url: http://10.0.0.9:9090, bearerToken: '${TEST_PROM_TOKEN}' }")
        )
        os.environ["TEST_PROM_TOKEN"] = "from-env"
        try:
            p = e.load()
        finally:
            del os.environ["TEST_PROM_TOKEN"]
        self.assertEqual(p.issues, [])
        self.assertEqual(p.prometheus.token, "from-env")

    def test_demo_adapter_and_chaos_refused_outside_demo(self):
        demo = SERVICE.format(name="shipping-api").replace("profile: service-basics", "profile: service-basics\n  adapter: demo")
        e = self.env(services={"shipping-api": demo})
        text = (e.root / "platform.yaml").read_text()
        (e.root / "platform.yaml").write_text(text + "    chaos: { controlUrl: http://control:8000 }\n")
        p = e.load()
        self.assertFalse(p.chaos_enabled)
        self.assertNotIn("shipping-api", p.services)
        self.assertTrue(any(i.field == "spec.integrations.chaos.controlUrl" for i in p.issues))
        self.assertTrue(any(i.field == "spec.adapter" for i in p.issues))

    def test_custom_profile_from_environment(self):
        e = self.env()
        (e.root / "profiles").mkdir()
        (e.root / "profiles" / "strict.yaml").write_text(textwrap.dedent("""
            apiVersion: sreledger.dev/v1alpha1
            kind: ScoringProfile
            metadata: { name: payments-strict, version: 1.0.0 }
            spec:
              bands: { gold: 95, silver: 80, bronze: 60 }
              gates: [owner, objective]
              checks:
                - { id: health, weight: 5 }
                - { id: objective, weight: 10 }
                - { id: owner, weight: 2 }
        """))
        text = (e.root / "platform.yaml").read_text()
        (e.root / "platform.yaml").write_text(text.replace("  services:", "  profiles: [profiles/*.yaml]\n  services:"))
        p = e.load()
        self.assertEqual(p.issues, [])
        snap = p.profiles["payments-strict"].snapshot()
        self.assertEqual(snap["gates"], ["owner", "objective"])
        self.assertEqual(snap["bands"], {"gold": 95, "silver": 80, "bronze": 60})

    def test_bad_profile_names_field(self):
        e = self.env()
        (e.root / "bad.yaml").write_text(textwrap.dedent("""
            apiVersion: sreledger.dev/v1alpha1
            kind: ScoringProfile
            metadata: { name: bad, version: 1.0.0 }
            spec:
              gates: [latencyTest]
              checks: [{ id: nope, weight: 5 }, { id: health, weight: 0 }]
        """))
        text = (e.root / "platform.yaml").read_text()
        (e.root / "platform.yaml").write_text(text.replace("  services:", "  profiles: [bad.yaml]\n  services:"))
        fields = {(i.field, str(i.value)) for i in e.load().issues}
        self.assertIn(("spec.checks[0].id", "nope"), fields)
        self.assertIn(("spec.checks[1].weight", "0"), fields)
        self.assertIn(("spec.gates[0]", "latencyTest"), fields)

    @unittest.skipUnless((ROOT / "environments").exists(), "repository checkout only")
    def test_packaged_environments_are_valid(self):
        for env in ["environments/demo", "examples/shipping-api/environment"]:
            p = load_platform(ROOT / env / "platform.yaml", PROFILES, CHECKS)
            self.assertEqual([str(i) for i in p.issues], [], env)
        # An empty environment is valid: services are added from the portal.
        p = load_platform(ROOT / "environments/template/platform.yaml", PROFILES, CHECKS)
        self.assertEqual(p.issues, [])

    def test_duplicate_service_reported(self):
        body = SERVICE.format(name="shipping-api")
        p = self.env(services={"shipping-api": body, "copy": body}).load()
        self.assertTrue(any("already defined" in i.message for i in p.issues))


class Network(unittest.IsolatedAsyncioTestCase):
    def test_rules_refuse_everything_and_metadata(self):
        for bad in ["0.0.0.0/0", "169.254.0.0/16", "169.254.169.254", "fe80::/64", "", "a b"]:
            with self.assertRaises(ValueError, msg=bad):
                parse_rule(bad)
        self.assertEqual(parse_rule("api.internal:8080").port, 8080)

    async def test_guard(self):
        g = Guard(["10.0.0.0/8", "127.0.0.1:9100", "api.internal:8080"])
        self.assertIsNone(await g.check("http://10.1.2.3:8080/healthz"))
        self.assertIn("not in spec.network.allow", await g.check("http://192.168.1.1/"))
        self.assertIn("metadata", await g.check("http://169.254.169.254/latest/meta-data"))
        self.assertIn("credentials", await g.check("http://user:pw@10.1.2.3/"))
        self.assertIn("http", await g.check("file:///etc/passwd"))
        self.assertIsNone(await g.check("http://127.0.0.1:9100/metrics"))
        self.assertIsNotNone(await g.check("http://127.0.0.1:22/"))
        self.assertIsNotNone(await Guard(["10.0.0.0/8"]).check("http://localhost:8080/"))

    def test_static_check(self):
        self.assertIsNone(static_check("http://api.internal:8080/x", ["api.internal:8080"]))
        self.assertIn("not in the allowed hosts", static_check("http://api.internal:9090/x", ["api.internal:8080"]))


def prom_payload(value):
    if value is None:
        return {"status": "success", "data": {"result": []}}
    return {"status": "success", "data": {"result": [{"metric": {}, "value": [0, str(value)]}]}}


class Adapters(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.e = Env()
        self.platform = self.e.load()
        self.service = self.platform.services["shipping-api"]
        self.prom_up = True
        self.values = {"min(up": 1, "max(time()": 3, "shipping_http_requests_total{job": 10.0,
                       'code=~"5.."': None, "histogram_quantile": 0.12}

    def tearDown(self):
        self.e.cleanup()

    def handler(self, request):
        url = str(request.url)
        if request.url.host == "10.0.0.9":
            if not self.prom_up:
                raise httpx.ConnectError("refused")
            if request.url.path.endswith("/rules"):
                return httpx.Response(200, json={"data": {"groups": [
                    {"rules": [{"name": "ShippingErrors", "labels": {"service": "shipping-api"}}]}]}})
            q = request.url.params["query"]
            for key in ('code=~"5.."', "min(up", "max(time()", "histogram_quantile", "shipping_http_requests_total{job"):
                if key in q:
                    return httpx.Response(200, json=prom_payload(self.values[key]))
            return httpx.Response(200, json=prom_payload(None))
        if url.endswith("/healthz") or url.endswith("/readyz"):
            return httpx.Response(200, text="ok")
        if url.endswith("/metrics"):
            return httpx.Response(200, text="# TYPE shipping_http_requests_total counter\n")
        if url.endswith("/openapi.json"):
            return httpx.Response(200, json=self.openapi)
        return httpx.Response(404)

    openapi = {"openapi": "3.0.3", "paths": {"/v1/quotes": {}}}

    async def run_eval(self):
        async with httpx.AsyncClient(transport=httpx.MockTransport(self.handler)) as client:
            return await evaluate(self.platform, self.service, client, ["carrier-gateway"])

    async def test_all_evidence_measured(self):
        r = await self.run_eval()
        f = r["facts"]
        for key in ("health", "ready", "metrics", "scrape", "rate", "errors", "histogram", "sli", "objective",
                    "budget", "alert", "slo", "timeout", "rto", "runbook", "procedure", "dependencies", "apiSpec"):
            self.assertEqual(f[key], 1, key)
        self.assertEqual(f["rpo"], -2)
        self.assertEqual(r["availability"], 1.0)
        self.assertEqual(r["profile"]["id"], "service-basics")
        caps = {c["id"]: c["status"] for c in r["capabilities"]}
        self.assertEqual(caps["prometheus"], "measured")
        self.assertEqual(caps["experiments"], "not-in-profile")

    async def test_prometheus_outage_is_unknown_and_health_still_measured(self):
        self.prom_up = False
        r = await self.run_eval()
        f = r["facts"]
        for key in ("scrape", "rate", "errors", "histogram", "sli", "objective", "budget"):
            self.assertEqual(f[key], -1, key)
            self.assertIn("Prometheus", r["notes"][key]["reason"])
        self.assertEqual(f["health"], 1)
        self.assertIsNone(r["availability"])
        caps = {c["id"]: c["status"] for c in r["capabilities"]}
        self.assertEqual(caps["prometheus"], "unavailable")
        self.assertEqual(caps["runtime"], "measured")

    async def test_errors_lower_availability_below_objective(self):
        self.values['code=~"5.."'] = 0.5
        r = await self.run_eval()
        self.assertAlmostEqual(r["availability"], 0.95)
        self.assertEqual(r["facts"]["objective"], 0)
        self.assertEqual(r["facts"]["sli"], 1)

    async def test_no_traffic_is_unknown_not_perfect(self):
        self.values["shipping_http_requests_total{job"] = 0.0
        r = await self.run_eval()
        self.assertEqual(r["facts"]["sli"], -1)
        self.assertEqual(r["notes"]["sli"]["reason"], "No requests in the window")

    async def test_unconfigured_prometheus_never_passes_or_excuses(self):
        self.platform.prometheus.url = None
        r = await self.run_eval()
        self.assertEqual(r["facts"]["objective"], -1)
        caps = {c["id"]: c for c in r["capabilities"]}
        self.assertEqual(caps["prometheus"]["status"], "not-configured")
        self.assertIn("platform.yaml", caps["prometheus"]["reason"])

    async def test_openapi_adapter_pass_and_fail(self):
        r = await self.run_eval()
        self.assertEqual(r["facts"]["apiSpec"], 1)
        self.openapi = {"openapi": "3.0.3", "paths": {}}
        r = await self.run_eval()
        self.assertEqual(r["facts"]["apiSpec"], 0)

    async def test_openapi_adapter_undeclared_is_unknown(self):
        del self.service.endpoints["openapi"]
        r = await self.run_eval()
        self.assertEqual(r["facts"]["apiSpec"], -1)
        self.assertIn("spec.endpoints.openapi", r["notes"]["apiSpec"]["reason"])

    async def test_experiment_checks_in_profile_are_unknown_with_reason(self):
        self.platform.profiles["service-basics"].checks.append({"id": "latencyTest", "weight": 4})
        try:
            r = await self.run_eval()
        finally:
            self.platform.profiles["service-basics"].checks.pop()
        self.assertEqual(r["facts"]["latencyTest"], -1)
        self.assertIn("Chaos Lab", r["notes"]["latencyTest"]["reason"])
        caps = {c["id"]: c["status"] for c in r["capabilities"]}
        self.assertEqual(caps["experiments"], "not-configured")

    async def test_policy_blocks_metadata_endpoint(self):
        self.service.endpoints["health"] = "http://169.254.169.254/latest/meta-data"
        r = await self.run_eval()
        self.assertEqual(r["facts"]["health"], -1)
        self.assertIn("network policy", r["notes"]["health"]["reason"])

    async def test_secret_query_strings_are_redacted_in_evidence(self):
        self.service.endpoints["health"] = "http://10.0.0.5:8080/healthz?token=abc123"
        r = await self.run_eval()
        self.assertNotIn("abc123", r["notes"]["health"]["evidence"])


class ServiceForm(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.e = Env(services={})
        self.root = self.e.root

    def tearDown(self):
        self.e.cleanup()

    def draft(self, **kw):
        from reliability.manage import Draft

        base = dict(
            name="billing-api", owner="billing", newTeam=True, profile="service-basics",
            endpoints={"health": "http://billing:9000/healthz"}, sloAvailability=99.5, sloWindow="5m",
            prometheus={"selector": 'job="billing"'}, runbookText="# billing\n## Recovery\nRestart.\n",
            approveHosts=["billing:9000"],
        )
        base.update(kw)
        return Draft(**base)

    async def test_save_writes_valid_files_and_approved_host(self):
        from reliability import manage

        p = self.e.load()
        self.assertEqual(await manage.save(self.draft(), p, True, set()), [])
        folder = self.root / "services" / "billing-api"
        for f in ("catalog-info.yaml", "reliability.yaml", "RUNBOOK.md"):
            self.assertTrue((folder / f).exists(), f)
        self.assertTrue((self.root / "catalog" / "team-billing.yaml").exists())
        self.assertIn("billing:9000", (self.root / "network.managed.yaml").read_text())
        again = self.e.load()
        self.assertEqual([str(i) for i in again.issues], [])
        svc = again.services["billing-api"]
        self.assertEqual((svc.slo_target, svc.endpoints["health"]), (0.995, "http://billing:9000/healthz"))
        draft, problem = manage.load_draft(again, "billing-api")
        self.assertIsNone(problem)
        self.assertEqual((draft.owner, draft.sloAvailability, draft.runbookText.startswith("# billing")),
                         ("billing", 99.5, True))

    async def test_unapproved_host_is_reported_not_written(self):
        from reliability import manage

        p = self.e.load()
        issues = await manage.save(self.draft(approveHosts=[]), p, True, set())
        self.assertTrue(any(i.field == "spec.endpoints.health" and "approve" in i.message for i in issues))
        self.assertFalse((self.root / "services" / "billing-api").exists())

    async def test_metadata_address_can_never_be_approved(self):
        from reliability import manage

        p = self.e.load()
        d = self.draft(endpoints={"health": "http://169.254.169.254/latest"}, approveHosts=["169.254.169.254:80"])
        hosts = await manage.needed_hosts(d, p.allow)
        self.assertEqual(hosts[0]["status"], "blocked")
        self.assertTrue(await manage.save(d, p, True, set()))
        self.assertFalse((self.root / "network.managed.yaml").exists())

    async def test_unknown_owner_and_duplicate_and_remove(self):
        from reliability import manage

        p = self.e.load()
        issues = await manage.save(self.draft(newTeam=False), p, True, {"payments"})
        self.assertTrue(any(i.field == "spec.owner" for i in issues))
        self.assertEqual(await manage.save(self.draft(), p, True, set()), [])
        self.assertTrue(await manage.save(self.draft(), self.e.load(), True, set()))
        self.assertIsNone(manage.remove(self.e.load(), "billing-api"))
        self.assertNotIn("billing-api", self.e.load().services)
        self.assertEqual(len(list((self.root / ".trash").iterdir())), 1)


LAB_PLATFORM = """
apiVersion: sreledger.dev/v1alpha1
kind: Platform
metadata: { name: lab }
spec:
  mode: demo
  services: [services.yaml, services/*/reliability.yaml]
  network:
    allow: ["control:8000"]
  integrations:
    prometheus: { url: "http://prometheus:9090" }
    chaos: { controlUrl: "http://control:8000" }
"""

LAB_SERVICES = """# The packaged services.
apiVersion: sreledger.dev/v1alpha1
kind: ServiceReliability
metadata:
  name: payment-service
spec:
  profile: banking-demo
  # read from the lab
  adapter: demo
---
apiVersion: sreledger.dev/v1alpha1
kind: ServiceReliability
metadata:
  name: order-service
spec:
  profile: banking-demo
  adapter: demo
"""

LAB_EVIDENCE = {
    "operator": "payment-platform", "target": 0.99,
    "notes": {"timeout": {"evidence": "outbound deadline ms=160"}, "rto": {"evidence": "RTO seconds=30"},
              "rpo": {"evidence": "N/A: stateless synthetic responses"}},
}


class LabServiceSwitch(unittest.IsolatedAsyncioTestCase):
    """A packaged lab service can be switched to Prometheus measurement in the form and back."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        (self.root / "platform.yaml").write_text(LAB_PLATFORM)
        (self.root / "services.yaml").write_text(LAB_SERVICES)

    def tearDown(self):
        self.dir.cleanup()

    def load(self):
        return load_platform(self.root / "platform.yaml", PROFILES, CHECKS)

    async def test_switch_edit_and_restore(self):
        from reliability import manage

        p = self.load()
        self.assertEqual([str(i) for i in p.issues], [])
        self.assertEqual(manage.convertible(p), ["order-service", "payment-service"])
        draft = manage.lab_draft(p, "payment-service", LAB_EVIDENCE)
        self.assertEqual((draft.owner, draft.sloAvailability, draft.timeoutMs, draft.rtoSeconds, draft.profile),
                         ("payment-platform", 99.0, 160, 30, "service-basics"))
        self.assertTrue(draft.identityExternal)
        self.assertIn("bank_requests_total", draft.prometheus.requests)
        draft.approveHosts = ["payment-service:8000"]
        self.assertEqual(await manage.save(draft, p, False, {"payment-platform"}), [])

        folder = self.root / "services" / "payment-service"
        self.assertTrue((folder / "reliability.yaml").exists())
        self.assertTrue((folder / manage.LAB_ORIGIN).exists())
        self.assertFalse((folder / "catalog-info.yaml").exists())  # identity stays in the packaged catalog
        shared = (self.root / "services.yaml").read_text()
        self.assertTrue(shared.startswith("# The packaged services."))
        self.assertNotIn("payment-service", shared)
        self.assertIn("order-service", shared)

        p = self.load()
        self.assertEqual([str(i) for i in p.issues], [])
        svc = p.services["payment-service"]
        self.assertEqual((svc.adapter, svc.slo_target), ("generic", 0.99))
        self.assertEqual((manage.convertible(p), manage.converted(p)), (["order-service"], ["payment-service"]))
        again, problem = manage.load_draft(p, "payment-service")
        self.assertIsNone(problem)
        self.assertEqual((again.identityExternal, again.owner), (True, "payment-platform"))
        again.sloAvailability = 99.9
        again.approveHosts = ["payment-service:8000"]  # the name does not resolve outside Docker
        self.assertEqual(await manage.save(again, p, False, {"payment-platform"}), [])
        self.assertFalse((folder / "catalog-info.yaml").exists())
        self.assertEqual(self.load().services["payment-service"].slo_target, 0.999)

        self.assertIsNone(manage.remove(self.load(), "payment-service"))
        p = self.load()
        self.assertEqual([str(i) for i in p.issues], [])
        self.assertEqual(p.services["payment-service"].adapter, "demo")
        self.assertEqual(manage.converted(p), [])
        self.assertIn("# read from the lab", (self.root / "services.yaml").read_text())


if __name__ == "__main__":
    unittest.main()
