"""Load and validate an environment: one Platform file, ServiceReliability files
and ScoringProfile files.

Identity, ownership and dependencies stay in Backstage catalog-info.yaml. These
files only carry what Backstage has no field for. Every problem is reported as
an Issue naming the file, the field path and the offending value, so an
operator knows exactly what to fix. Secret values are never echoed.
"""

from __future__ import annotations

import ipaddress
import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import yaml

API_VERSION = "sreledger.dev/v1alpha1"
NAME = re.compile(r"^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")
ENV_REF = re.compile(r"\$\{([A-Z_][A-Z0-9_]*)(?::-([^}]*))?\}")
DURATION = re.compile(r"^([1-9][0-9]*)(s|m|h|d)$")
VERSION = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+$")
MATCHER = r'\s*[a-zA-Z_][a-zA-Z0-9_]*\s*(=|!=|=~|!~)\s*"(?:[^"\\]|\\.)*"\s*'
SELECTOR = re.compile(rf"^{MATCHER}(,{MATCHER})*$")
CRITICALITY = ("tier-1", "tier-2", "tier-3")
ENDPOINTS = ("health", "ready", "metrics", "openapi")
SECONDS = {"s": 1, "m": 60, "h": 3600, "d": 86400}
# Network destinations approved in the portal's service form. Kept apart from
# platform.yaml so the operator's comments and layout are never rewritten.
MANAGED_ALLOW = "network.managed.yaml"

DEFAULT_QUERIES = {
    "requests": "sum(rate(http_requests_total{$selector}[$window]))",
    "errors": 'sum(rate(http_requests_total{$selector,code=~"5.."}[$window]))',
    "latencyP95": "histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{$selector}[$window])))",
}


@dataclass
class Issue:
    file: str
    field: str
    value: Any
    message: str

    def as_dict(self):
        return {"file": self.file, "field": self.field, "value": self.value, "message": self.message}

    def __str__(self):
        shown = json.dumps(self.value) if self.value is not None else "(missing)"
        return f"{self.file}: {self.field} = {shown} -> {self.message}"


@dataclass
class Profile:
    id: str
    version: str
    description: str
    checks: list[dict]
    gates: list[str]
    bands: dict[str, float]
    max_age_seconds: int
    file: str

    def snapshot(self):
        """The exact definition stored with every assessment it produced."""
        return {
            "id": self.id,
            "version": self.version,
            "checks": self.checks,
            "gates": self.gates,
            "bands": self.bands,
            "maxAgeSeconds": self.max_age_seconds,
        }


@dataclass
class Prometheus:
    url: str | None = None
    token: str | None = None
    timeout: float = 3.0
    max_staleness: int = 60


@dataclass
class ServiceConfig:
    name: str
    file: str
    profile: str
    adapter: str = "generic"
    criticality: str | None = None
    on_call: str | None = None
    endpoints: dict[str, str] = field(default_factory=dict)
    runbook: str | None = None
    dashboard: str | None = None
    slo_target: float | None = None
    slo_window: str = "5m"
    selector: str | None = None
    queries: dict[str, str] = field(default_factory=dict)
    alert_label: str = "service"
    timeout_ms: int | None = None
    rto_seconds: int | None = None
    rpo: str | None = None
    base: Path = Path(".")


@dataclass
class Platform:
    name: str
    mode: str
    file: str
    root: Path
    prometheus: Prometheus
    grafana_url: str | None
    grafana_service_link: str | None
    control_url: str | None
    allow: list[str]
    services: dict[str, ServiceConfig]
    profiles: dict[str, Profile]
    issues: list[Issue]
    management: bool = True

    @property
    def managed_allow_file(self) -> Path:
        return self.root / MANAGED_ALLOW

    @property
    def chaos_enabled(self):
        return self.mode == "demo" and bool(self.control_url)


class _Reader:
    """Typed access to one YAML document that records issues instead of raising."""

    def __init__(self, file: str, data: Any, issues: list[Issue], secrets: set[str]):
        self.file, self.data, self.issues, self.secrets = file, data, issues, secrets

    def issue(self, path, value, message):
        if path in self.secrets:
            value = "<secret>"
        self.issues.append(Issue(self.file, path, value, message))

    def get(self, path, kind=None, default=None, required=False):
        node = self.data
        for part in path.split("."):
            if not isinstance(node, dict) or part not in node:
                if required:
                    self.issue(path, None, "required field is missing")
                return default
            node = node[part]
        if node is None:
            if required:
                self.issue(path, None, "required field is missing")
            return default
        kinds = kind if isinstance(kind, tuple) else (kind,)
        if kind is not None and (not isinstance(node, kind) or isinstance(node, bool) and bool not in kinds):
            names = kind.__name__ if isinstance(kind, type) else " or ".join(k.__name__ for k in kind)
            self.issue(path, node, f"must be a {names}")
            return default
        return node


def resolve_env(value: Any, path: str, secrets: set[str], env=os.environ):
    """Expand ${VAR} and ${VAR:-default}. Remembers which paths came from env refs."""
    if isinstance(value, str):
        if ENV_REF.search(value):
            secrets.add(path)
            return ENV_REF.sub(lambda m: env.get(m.group(1), m.group(2) or ""), value)
        return value
    if isinstance(value, dict):
        return {k: resolve_env(v, f"{path}.{k}" if path else k, secrets, env) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve_env(v, f"{path}[{i}]", secrets, env) for i, v in enumerate(value)]
    return value


def _load(path: Path, root: Path, issues: list[Issue]):
    rel = _rel(path, root)
    try:
        documents = [d for d in yaml.safe_load_all(path.read_text(encoding="utf-8")) if d is not None]
    except (OSError, yaml.YAMLError) as exc:
        issues.append(Issue(rel, "(file)", None, f"cannot be parsed: {str(exc).splitlines()[0]}"))
        return rel, []
    return rel, documents


def _rel(path: Path, root: Path):
    try:
        return path.resolve().relative_to(root.resolve().parent).as_posix()
    except ValueError:
        return path.as_posix()


def _header(r: _Reader, kind: str):
    if r.get("apiVersion", str) != API_VERSION:
        r.issue("apiVersion", r.get("apiVersion"), f"must be {API_VERSION}")
        return False
    if r.get("kind", str) != kind:
        r.issue("kind", r.get("kind"), f"must be {kind}")
        return False
    return True


def _url(r: _Reader, path, value, allow_relative=False):
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        r.issue(path, value, "must be a string URL")
        return None
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        if allow_relative and not parts.scheme:
            return value
        r.issue(path, value, "must be an http:// or https:// URL")
        return None
    if parts.username or parts.password:
        r.issue(path, "<redacted>", "must not embed credentials; use an env reference for tokens instead")
        return None
    return value


def load_check_catalog(path: Path):
    return {c["id"]: c for c in json.loads(path.read_text(encoding="utf-8"))}


def load_profile(path: Path, root: Path, catalog: dict, issues: list[Issue]) -> Profile | None:
    rel, docs = _load(path, root, issues)
    if len(docs) != 1:
        if docs:
            issues.append(Issue(rel, "(file)", len(docs), "must contain exactly one ScoringProfile"))
        return None
    r = _Reader(rel, docs[0], issues, set())
    if not _header(r, "ScoringProfile"):
        return None
    before = len(issues)
    pid = r.get("metadata.name", str, required=True)
    if pid and not NAME.match(pid):
        r.issue("metadata.name", pid, "use lowercase letters, digits and dashes")
    version = r.get("metadata.version", str, required=True)
    if version and not VERSION.match(version):
        r.issue("metadata.version", version, "must be MAJOR.MINOR.PATCH; bump it whenever weights change")
    checks = []
    seen = set()
    for i, item in enumerate(r.get("spec.checks", list, [], required=True)):
        cid = item.get("id") if isinstance(item, dict) else None
        weight = item.get("weight") if isinstance(item, dict) else None
        if cid not in catalog:
            r.issue(f"spec.checks[{i}].id", cid, f"unknown check; supported: {', '.join(sorted(catalog))}")
            continue
        if cid in seen:
            r.issue(f"spec.checks[{i}].id", cid, "listed twice")
            continue
        if not isinstance(weight, int) or isinstance(weight, bool) or not 1 <= weight <= 100:
            r.issue(f"spec.checks[{i}].weight", weight, "must be an integer from 1 to 100")
            continue
        seen.add(cid)
        checks.append({"id": cid, "weight": weight})
    gates = r.get("spec.gates", list, [])
    for i, g in enumerate(gates):
        if g not in seen:
            r.issue(f"spec.gates[{i}]", g, "a gate must be one of this profile's checks")
    bands = r.get("spec.bands", dict, {"gold": 90, "silver": 75, "bronze": 50})
    try:
        gold, silver, bronze = (float(bands[k]) for k in ("gold", "silver", "bronze"))
        if not 100 >= gold > silver > bronze >= 0:
            raise ValueError
    except (KeyError, TypeError, ValueError):
        r.issue("spec.bands", bands, "needs gold > silver > bronze, each between 0 and 100")
        gold, silver, bronze = 90.0, 75.0, 50.0
    max_age = r.get("spec.maxAgeSeconds", int, 150)
    if not 30 <= max_age <= 3600:
        r.issue("spec.maxAgeSeconds", max_age, "must be between 30 and 3600")
    if len(issues) > before:
        return None
    return Profile(
        id=pid,
        version=version,
        description=r.get("metadata.description", str, ""),
        checks=checks,
        gates=list(gates),
        bands={"gold": gold, "silver": silver, "bronze": bronze},
        max_age_seconds=max_age,
        file=rel,
    )


def window_seconds(window: str) -> int:
    m = DURATION.match(window)
    return int(m.group(1)) * SECONDS[m.group(2)] if m else 0


def load_service(doc: dict, rel: str, base: Path, platform_allow, profiles, issues) -> ServiceConfig | None:
    secrets: set[str] = set()
    data = resolve_env(doc, "", secrets)
    r = _Reader(rel, data, issues, secrets)
    if not _header(r, "ServiceReliability"):
        return None
    before = len(issues)
    name = r.get("metadata.name", str, required=True)
    if name and not NAME.match(name):
        r.issue("metadata.name", name, "must equal the catalog Component name (lowercase, digits, dashes)")
    profile = r.get("spec.profile", str, required=True)
    if profile and profile not in profiles:
        r.issue("spec.profile", profile, f"unknown profile; available: {', '.join(sorted(profiles))}")
    adapter = r.get("spec.adapter", str, "generic")
    if adapter not in ("generic", "demo"):
        r.issue("spec.adapter", adapter, "must be generic (or demo for the packaged banking lab)")
    criticality = r.get("spec.criticality", str)
    if criticality is not None and criticality not in CRITICALITY:
        r.issue("spec.criticality", criticality, "must be tier-1, tier-2 or tier-3")
    endpoints = {}
    for key, value in (r.get("spec.endpoints", dict, {}) or {}).items():
        if key not in ENDPOINTS:
            r.issue(f"spec.endpoints.{key}", value, f"unknown endpoint; supported: {', '.join(ENDPOINTS)}")
            continue
        url = _url(r, f"spec.endpoints.{key}", value)
        if url:
            from reliability.netguard import static_check

            problem = static_check(url, platform_allow)
            if problem:
                r.issue(f"spec.endpoints.{key}", url, problem + " (edit spec.network.allow in platform.yaml)")
            else:
                endpoints[key] = url
    target = r.get("spec.slo.availability", (int, float))
    if target is not None and not 0 < target < 1:
        r.issue("spec.slo.availability", target, "must be a fraction between 0 and 1, e.g. 0.995")
        target = None
    window = r.get("spec.slo.window", str, "5m")
    if not DURATION.match(window) or not 60 <= window_seconds(window) <= 30 * 86400:
        r.issue("spec.slo.window", window, "must be a Prometheus duration from 1m to 30d, e.g. 5m or 28d")
        window = "5m"
    selector = r.get("spec.prometheus.selector", str)
    if selector is not None and not SELECTOR.match(selector):
        r.issue("spec.prometheus.selector", selector, 'must be label matchers without braces, e.g. job="shipping-api"')
        selector = None
    queries = {}
    for key in DEFAULT_QUERIES:
        q = r.get(f"spec.prometheus.{key}", str)
        if q is not None:
            if "$selector" not in q:
                r.issue(f"spec.prometheus.{key}", q, "must reference $selector so it only measures this service")
            else:
                queries[key] = q
    for key in (r.get("spec.prometheus", dict, {}) or {}):
        if key not in ("selector", "alertLabel", *DEFAULT_QUERIES):
            r.issue(f"spec.prometheus.{key}", r.get(f"spec.prometheus.{key}"), "unknown field")
    timeout = r.get("spec.resilience.timeoutMs", int)
    if timeout is not None and not 1 <= timeout <= 600000:
        r.issue("spec.resilience.timeoutMs", timeout, "must be between 1 and 600000")
    rto = r.get("spec.recovery.rtoSeconds", int)
    if rto is not None and rto <= 0:
        r.issue("spec.recovery.rtoSeconds", rto, "must be a positive number of seconds")
    rpo = r.get("spec.recovery.rpo", str)
    runbook = r.get("spec.runbook", str)
    if runbook and not urlsplit(runbook).scheme:
        path = (base / runbook).resolve()
        if base.resolve() not in path.parents:
            r.issue("spec.runbook", runbook, "a local runbook must stay inside the environment directory")
            runbook = None
    elif runbook:
        runbook = _url(r, "spec.runbook", runbook)
    dashboard = _url(r, "spec.dashboard", r.get("spec.dashboard", str))
    for key in r.data.get("spec", {}) or {}:
        if key not in (
            "profile", "adapter", "criticality", "onCall", "endpoints", "runbook", "dashboard",
            "slo", "prometheus", "resilience", "recovery",
        ):
            r.issue(f"spec.{key}", r.get(f"spec.{key}"), "unknown field")
    if len(issues) > before:
        return None
    return ServiceConfig(
        name=name,
        file=rel,
        profile=profile,
        adapter=adapter,
        criticality=criticality,
        on_call=r.get("spec.onCall", str),
        endpoints=endpoints,
        runbook=runbook,
        dashboard=dashboard,
        slo_target=float(target) if target is not None else None,
        slo_window=window,
        selector=selector,
        queries=queries,
        alert_label=r.get("spec.prometheus.alertLabel", str, "service"),
        timeout_ms=timeout,
        rto_seconds=rto,
        rpo=rpo,
        base=base,
    )


def load_platform(path: Path, builtin_profiles: Path, checks: Path) -> Platform:
    path = Path(path)
    root = path.parent
    issues: list[Issue] = []
    catalog = load_check_catalog(checks)
    rel, docs = _load(path, root, issues)
    secrets: set[str] = set()
    data = resolve_env(docs[0], "", secrets) if len(docs) == 1 else {}
    r = _Reader(rel, data, issues, secrets)
    empty = Platform("invalid", "own", rel, root, Prometheus(), None, None, None, [], {}, {}, issues)
    if len(docs) != 1:
        issues.append(Issue(rel, "(file)", len(docs), "must contain exactly one Platform document"))
        return empty
    if not _header(r, "Platform"):
        return empty
    mode = r.get("spec.mode", str, "own")
    if mode not in ("demo", "own"):
        r.issue("spec.mode", mode, "must be demo or own")
        mode = "own"
    allow = []
    for i, entry in enumerate(r.get("spec.network.allow", list, []) or []):
        from reliability.netguard import parse_rule

        try:
            parse_rule(entry)
            allow.append(entry)
        except ValueError as exc:
            r.issue(f"spec.network.allow[{i}]", entry, str(exc))
    managed = root / MANAGED_ALLOW
    if managed.exists():
        mrel, mdocs = _load(managed, root, issues)
        mr = _Reader(mrel, mdocs[0] if len(mdocs) == 1 else {}, issues, set())
        for i, entry in enumerate(mr.get("allow", list, []) or []):
            from reliability.netguard import parse_rule

            try:
                parse_rule(entry)
                if entry not in allow:
                    allow.append(entry)
            except ValueError as exc:
                mr.issue(f"allow[{i}]", entry, str(exc))
    management = r.get("spec.management.enabled", bool, True)
    prom = Prometheus()
    prom.url = _url(r, "spec.integrations.prometheus.url", r.get("spec.integrations.prometheus.url", str))
    token = r.get("spec.integrations.prometheus.bearerToken", str)
    if token is not None and "spec.integrations.prometheus.bearerToken" not in secrets:
        r.issue("spec.integrations.prometheus.bearerToken", "<redacted>", "write ${ENV_VAR}; never a literal token")
    prom.token = token or None
    prom.timeout = float(r.get("spec.integrations.prometheus.timeoutSeconds", (int, float), 3))
    prom.max_staleness = r.get("spec.integrations.prometheus.maxStalenessSeconds", int, 60)
    if prom.url:
        host = urlsplit(prom.url).hostname or ""
        try:
            if ipaddress.ip_address(host).is_link_local:
                r.issue("spec.integrations.prometheus.url", prom.url, "link-local and metadata addresses are refused")
                prom.url = None
        except ValueError:
            pass
    grafana = _url(r, "spec.integrations.grafana.url", r.get("spec.integrations.grafana.url", str))
    link = r.get("spec.integrations.grafana.serviceLink", str)
    control = _url(r, "spec.integrations.chaos.controlUrl", r.get("spec.integrations.chaos.controlUrl", str))
    if control and mode != "demo":
        r.issue("spec.integrations.chaos.controlUrl", control, "fault injection is only available in demo mode")
        control = None
    profiles: dict[str, Profile] = {}
    profile_files = sorted(Path(builtin_profiles).glob("*.yaml"))
    for pattern in r.get("spec.profiles", list, []) or []:
        profile_files += sorted(root.glob(pattern))
    for file in profile_files:
        p = load_profile(file, root, catalog, issues)
        if p is None:
            continue
        if p.id in profiles:
            issues.append(Issue(p.file, "metadata.name", p.id, f"duplicates profile from {profiles[p.id].file}"))
            continue
        profiles[p.id] = p
    services: dict[str, ServiceConfig] = {}
    patterns = r.get("spec.services", list, [], required=True) or []
    for pattern in patterns:
        # An empty match is normal: services are usually added from the portal.
        for file in sorted(root.glob(pattern)):
            srel, sdocs = _load(file, root, issues)
            for doc in sdocs:
                svc = load_service(doc, srel, file.parent, allow, profiles, issues)
                if svc is None:
                    continue
                if svc.name in services:
                    issues.append(Issue(srel, "metadata.name", svc.name, f"already defined in {services[svc.name].file}"))
                    continue
                if svc.adapter == "demo" and mode != "demo":
                    issues.append(Issue(srel, "spec.adapter", "demo", "the demo adapter only runs in demo mode"))
                    continue
                services[svc.name] = svc
    return Platform(
        name=r.get("metadata.name", str, root.name),
        mode=mode,
        file=rel,
        root=root,
        prometheus=prom,
        grafana_url=grafana,
        grafana_service_link=link,
        control_url=control,
        allow=allow,
        services=services,
        profiles=profiles,
        issues=issues,
        management=management,
    )
