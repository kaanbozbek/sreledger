"""Run the adapters a service's profile needs and return Tech Insights facts.

The output keeps the shape the Backstage fact retriever already understood
(facts, notes, operator, availability, budget, target, dependency) and adds
profile, window, criticality, capabilities and links.
"""

from __future__ import annotations

from urllib.parse import urlsplit, urlunsplit

import httpx

from reliability.adapters import OTHER_CAPABILITIES, REGISTRY, capability_groups
from reliability.config import Platform, ServiceConfig
from reliability.netguard import Guard

UNKNOWN, NA = -1, -2
CATALOG_FACTS = ("owner", "criticality")  # evaluated by the Backstage retriever


def redact(url: str) -> str:
    parts = urlsplit(url)
    host = parts.hostname or ""
    if parts.port:
        host += f":{parts.port}"
    return urlunsplit((parts.scheme, host, parts.path, "<redacted>" if parts.query else "", ""))


class Context:
    def __init__(self, platform: Platform, service: ServiceConfig, client: httpx.AsyncClient, dependencies):
        self.platform, self.service, self.client = platform, service, client
        self.guard = Guard(platform.allow)
        self.dependencies = list(dependencies)
        self.facts: dict[str, int] = {}
        self.notes: dict[str, dict] = {}
        self.availability = None
        self.budget = None
        self.redact = redact

    def record(self, key, value, evidence, source, reason=None):
        if value == "N/A":
            self.facts[key] = NA
        else:
            self.facts[key] = UNKNOWN if value is None else int(bool(value))
        note = {"source": source, "evidence": str(evidence)[:600]}
        if reason and self.facts[key] in (UNKNOWN, NA):
            note["reason"] = str(reason)[:300]
        self.notes[key] = note

    async def fetch(self, url, limit=2_000_000):
        """GET a team-supplied URL under the network policy. Returns (response, error, blocked)."""
        problem = await self.guard.check(url)
        if problem:
            return None, problem, True
        try:
            async with self.client.stream("GET", url, follow_redirects=False, timeout=4) as r:
                body = b""
                async for chunk in r.aiter_bytes():
                    body += chunk
                    if len(body) > limit:
                        return None, f"response larger than {limit} bytes", False
                if r.is_redirect:
                    return None, f"HTTP {r.status_code} redirect is not followed", False
                return httpx.Response(r.status_code, headers=r.headers, content=body), None, False
        except httpx.HTTPError as exc:
            return None, f"connection failed ({type(exc).__name__})", False


def capabilities(profile_ids, facts, notes, unavailable: dict[str, str | None]):
    out = []
    for cid, label, provides in capability_groups():
        checks = [c for c in provides if c in profile_ids]
        measured = sum(1 for c in checks if facts.get(c, UNKNOWN) != UNKNOWN)
        reason = unavailable.get(cid)
        if not checks:
            status = "not-in-profile"
        elif reason:
            status = "not-configured"
        elif cid == "catalog":
            status = "measured"
        elif measured == len(checks):
            status = "measured"
        elif measured == 0:
            status = "unavailable"
            reasons = {notes.get(c, {}).get("reason") for c in checks} - {None}
            reason = "; ".join(sorted(reasons)) or None
        else:
            status = "partial"
        out.append({"id": cid, "label": label, "status": status, "checks": checks,
                    "measured": measured if cid != "catalog" else len(checks), "reason": reason})
    return out


async def evaluate(platform: Platform, service: ServiceConfig, client, dependencies=(), owner=None):
    profile = platform.profiles[service.profile]
    wanted = [c["id"] for c in profile.checks]
    if service.adapter == "demo":
        return await _demo(platform, service, client, profile, wanted)
    ctx = Context(platform, service, client, dependencies)
    unavailable: dict[str, str | None] = {}
    for adapter in REGISTRY:
        needed = [c for c in adapter.provides if c in wanted]
        if not needed:
            continue
        reason = adapter.unavailable(ctx)
        unavailable[adapter.id] = reason
        if reason:
            for key in needed:
                ctx.record(key, None, "adapter not configured", adapter.label, reason)
            continue
        try:
            await adapter.run(ctx)
        except Exception as exc:  # an adapter bug must not hide other evidence
            for key in needed:
                if key not in ctx.facts:
                    ctx.record(key, None, f"{adapter.id} adapter error", adapter.label, f"Adapter failed: {exc}")
    for cid, label, provides, reason in OTHER_CAPABILITIES:
        if cid == "catalog":
            continue
        unavailable[cid] = reason
        for key in provides:
            if key in wanted:
                ctx.record(key, None, "no adapter in this environment", label, reason)
    for key in wanted:
        if key not in ctx.facts and key not in CATALOG_FACTS:
            ctx.record(key, None, "no adapter produces this evidence", "collector", "No adapter produces this evidence")
    facts = {k: v for k, v in ctx.facts.items() if k in wanted}
    return {
        "facts": facts,
        "notes": {k: v for k, v in ctx.notes.items() if k in wanted},
        "operator": service.on_call,
        "criticality": service.criticality,
        "availability": ctx.availability,
        "budget": ctx.budget,
        "target": service.slo_target,
        "window": service.slo_window,
        "dependency": ", ".join(dependencies) if dependencies else None,
        "profile": profile.snapshot(),
        "capabilities": capabilities(wanted, facts, ctx.notes, unavailable),
        "links": links(platform, service),
    }


def links(platform: Platform, service: ServiceConfig):
    out = {}
    if service.dashboard:
        out["dashboard"] = service.dashboard
    elif platform.grafana_url and platform.grafana_service_link:
        out["dashboard"] = platform.grafana_service_link.replace("{url}", platform.grafana_url.rstrip("/")).replace(
            "{service}", service.name
        )
    return out


async def _demo(platform, service, client, profile, wanted):
    """Packaged banking services keep their original collector unchanged."""
    try:
        r = await client.get(f"{platform.control_url.rstrip('/')}/evidence/{service.name}", timeout=12)
        r.raise_for_status()
        data = r.json()
    except (httpx.HTTPError, ValueError) as exc:
        data = {"facts": {}, "notes": {}, "error": f"demo collector unavailable ({type(exc).__name__})"}
    facts = {k: v for k, v in data.get("facts", {}).items() if k in wanted}
    unavailable = {} if "error" not in data else {a.id: data["error"] for a in REGISTRY}
    data.update(
        facts=facts,
        profile=profile.snapshot(),
        window="2m",
        criticality=None,
        capabilities=capabilities(wanted, facts, data.get("notes", {}), unavailable),
        links=links(platform, service),
    )
    data.pop("error", None)
    return data
