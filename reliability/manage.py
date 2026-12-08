"""Add, edit, test and remove services from the portal's service form.

The form never bypasses validation: a draft becomes the same catalog-info.yaml
and reliability.yaml an operator would write by hand, is checked by the same
loader, and is only written when it has no issues. Writing configuration grants
no fault, load or restart rights; network destinations are added only when the
user explicitly approves them, and blocked ranges (cloud metadata, link-local)
can never be approved.
"""

from __future__ import annotations

import os
import re
import time
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

from reliability.config import (
    API_VERSION,
    CRITICALITY,
    MANAGED_ALLOW,
    NAME,
    Issue,
    Platform,
    load_service,
)
from reliability.netguard import Guard, _target, parse_rule, static_check

HEADER = "# Managed by the SRE Ledger service form. Hand edits are kept; comments are not.\n"
TEAM = re.compile(r"^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")
REF = re.compile(r"^(component|resource|system|api):(default/)?[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")


class Endpoints(BaseModel):
    health: str = ""
    ready: str = ""
    metrics: str = ""
    openapi: str = ""


class PromDraft(BaseModel):
    selector: str = ""
    requests: str = ""
    errors: str = ""
    latencyP95: str = ""


class Draft(BaseModel):
    name: str = Field(max_length=63)
    description: str = Field("", max_length=300)
    owner: str = Field(max_length=63)
    newTeam: bool = False
    system: str = Field("", max_length=63)
    lifecycle: Literal["production", "experimental", "deprecated"] = "production"
    dependsOn: list[str] = Field(default_factory=list, max_length=50)
    criticality: str = ""
    profile: str
    endpoints: Endpoints = Field(default_factory=Endpoints)
    prometheus: PromDraft = Field(default_factory=PromDraft)
    sloAvailability: float | None = None  # percent, e.g. 99.5
    sloWindow: str = "5m"
    timeoutMs: int | None = None
    rtoSeconds: int | None = None
    rpo: str = Field("", max_length=300)
    runbookUrl: str = Field("", max_length=2000)
    runbookText: str = Field("", max_length=100_000)
    dashboard: str = Field("", max_length=2000)
    approveHosts: list[str] = Field(default_factory=list, max_length=10)


def _clean(d):
    """Drop empty values so the written YAML only contains what was set."""
    if isinstance(d, dict):
        out = {k: _clean(v) for k, v in d.items()}
        return {k: v for k, v in out.items() if v not in (None, "", [], {})}
    return d


def documents(draft: Draft):
    catalog = {
        "apiVersion": "backstage.io/v1alpha1",
        "kind": "Component",
        "metadata": {"name": draft.name, "description": draft.description},
        "spec": {
            "type": "service",
            "lifecycle": draft.lifecycle,
            "owner": draft.owner,
            "system": draft.system,
            "dependsOn": list(draft.dependsOn),
        },
    }
    runbook = "RUNBOOK.md" if draft.runbookText.strip() else draft.runbookUrl
    reliability = {
        "apiVersion": API_VERSION,
        "kind": "ServiceReliability",
        "metadata": {"name": draft.name},
        "spec": {
            "profile": draft.profile,
            "criticality": draft.criticality,
            "endpoints": draft.endpoints.model_dump(),
            "runbook": runbook,
            "dashboard": draft.dashboard,
            "slo": {
                "availability": None if draft.sloAvailability is None else round(draft.sloAvailability / 100, 6),
                "window": draft.sloWindow if draft.sloAvailability is not None else "",
            },
            "prometheus": draft.prometheus.model_dump(),
            "resilience": {"timeoutMs": draft.timeoutMs},
            "recovery": {"rtoSeconds": draft.rtoSeconds, "rpo": draft.rpo},
        },
    }
    return _clean(catalog), _clean(reliability)


def _urls(draft: Draft):
    urls = [(f"spec.endpoints.{k}", u) for k, u in draft.endpoints.model_dump().items() if u]
    if draft.runbookUrl and not draft.runbookText.strip():
        urls.append(("spec.runbook", draft.runbookUrl))
    return urls


async def needed_hosts(draft: Draft, allow: list[str]) -> list[dict]:
    """Destinations the network policy does not cover yet, resolved like a real request.

    status is "needs-approval" when adding host:port would allow it, or "blocked"
    when no rule can (cloud metadata, link-local, invalid URL).
    """
    out, seen = [], set()
    for field, url in _urls(draft):
        problem = await Guard(allow).check(url)
        if problem is None:
            continue
        try:
            host, port = _target(url)
        except ValueError as exc:
            out.append({"field": field, "rule": url, "status": "blocked", "reason": str(exc)})
            continue
        rule = f"[{host}]:{port}" if ":" in host else f"{host}:{port}"
        if rule in seen:
            continue
        seen.add(rule)
        try:
            parse_rule(rule)
        except ValueError as exc:
            out.append({"field": field, "rule": rule, "status": "blocked", "reason": str(exc)})
            continue
        after = await Guard(allow + [rule]).check(url)
        if after is None or (after.endswith("does not resolve") and static_check(url, allow + [rule]) is None):
            note = None if after is None else f"{after} from the collector right now"
            out.append({"field": field, "rule": rule, "status": "needs-approval", "reason": note or problem})
        else:
            out.append({"field": field, "rule": rule, "status": "blocked", "reason": after})
    return out


def _issues_for(draft: Draft, platform: Platform, known_owners: set[str] | None):
    issues: list[Issue] = []
    rel = f"{platform.root.name}/services/{draft.name}"
    if not NAME.match(draft.name):
        issues.append(Issue(f"{rel}/catalog-info.yaml", "metadata.name", draft.name,
                            "lowercase letters, digits and dashes, 1-63 characters"))
    if not TEAM.match(draft.owner):
        issues.append(Issue(f"{rel}/catalog-info.yaml", "spec.owner", draft.owner,
                            "choose a team (lowercase letters, digits and dashes)"))
    elif known_owners is not None and not draft.newTeam and draft.owner not in known_owners:
        issues.append(Issue(f"{rel}/catalog-info.yaml", "spec.owner", draft.owner,
                            "no catalog Group has this name; pick one or create the team"))
    if draft.system and not TEAM.match(draft.system):
        issues.append(Issue(f"{rel}/catalog-info.yaml", "spec.system", draft.system, "invalid system name"))
    for i, ref in enumerate(draft.dependsOn):
        if not REF.match(ref):
            issues.append(Issue(f"{rel}/catalog-info.yaml", f"spec.dependsOn[{i}]", ref,
                                "must look like component:name or resource:name"))
    if draft.criticality and draft.criticality not in CRITICALITY:
        issues.append(Issue(f"{rel}/reliability.yaml", "spec.criticality", draft.criticality,
                            "must be tier-1, tier-2 or tier-3"))
    if draft.sloAvailability is not None and not 0 < draft.sloAvailability < 100:
        issues.append(Issue(f"{rel}/reliability.yaml", "spec.slo.availability", draft.sloAvailability,
                            "enter a percentage between 0 and 100, e.g. 99.5"))
    return issues


async def build(draft: Draft, platform: Platform, known_owners: set[str] | None = None):
    """Validate a draft. Returns (service config or None, issues, allow list used, host review)."""
    issues = _issues_for(draft, platform, known_owners)
    rel_file = f"{platform.root.name}/services/{draft.name}/reliability.yaml"
    hosts = await needed_hosts(draft, platform.allow)
    approved = []
    for h in hosts:
        if h["status"] == "needs-approval" and h["rule"] in draft.approveHosts:
            approved.append(h["rule"])
        elif h["status"] == "needs-approval":
            issues.append(Issue(rel_file, h["field"], h["rule"], "not in the network policy; approve this destination"))
        else:
            issues.append(Issue(rel_file, h["field"], h["rule"], f"blocked: {h['reason']}"))
    allow = platform.allow + approved
    _, doc = documents(draft)
    base = platform.root / "services" / draft.name
    rel = f"{platform.root.name}/services/{draft.name}/reliability.yaml"
    svc = load_service(doc, rel, base, allow, platform.profiles, issues)
    if svc is not None:
        if draft.runbookText.strip():
            svc.runbook = None  # the file does not exist yet; documentation is checked after saving
    return (svc if not issues else None), issues, allow, hosts


def _dump(doc) -> str:
    return HEADER + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=1000)


def _write(path: Path, text: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def writable(platform: Platform) -> str | None:
    if not platform.management:
        return "Editing is disabled by spec.management.enabled: false in platform.yaml"
    probe = platform.root / ".sreledger-write-test"
    try:
        probe.write_text("", encoding="utf-8")
        probe.unlink()
    except OSError:
        return "The environment directory is mounted read-only; services can only be added as files"
    return None


def folder(platform: Platform, name: str) -> Path:
    return platform.root / "services" / name


async def save(draft: Draft, platform: Platform, create: bool, known_owners: set[str] | None):
    if create and folder(platform, draft.name).exists():
        return [Issue(f"services/{draft.name}", "metadata.name", draft.name, "a service with this name already exists")]
    if create and draft.name in platform.services:
        return [Issue(platform.services[draft.name].file, "metadata.name", draft.name, "already defined in this file")]
    svc, issues, allow, _ = await build(draft, platform, known_owners)
    if issues:
        return issues
    catalog, reliability = documents(draft)
    target = folder(platform, draft.name)
    if draft.newTeam:
        team_file = platform.root / "catalog" / f"team-{draft.owner}.yaml"
        if not team_file.exists():
            _write(team_file, _dump({
                "apiVersion": "backstage.io/v1alpha1",
                "kind": "Group",
                "metadata": {"name": draft.owner},
                "spec": {"type": "team", "children": []},
            }))
    new_rules = [r for r in allow if r not in platform.allow]
    if new_rules:
        managed = platform.root / MANAGED_ALLOW
        existing = []
        if managed.exists():
            existing = (yaml.safe_load(managed.read_text(encoding="utf-8")) or {}).get("allow", []) or []
        _write(managed, HEADER + "# Destinations approved in the portal. Edit or remove entries here.\n"
               + yaml.safe_dump({"allow": existing + [r for r in new_rules if r not in existing]}, sort_keys=False))
    if draft.runbookText.strip():
        _write(target / "RUNBOOK.md", draft.runbookText.replace("\r\n", "\n"))
    elif (target / "RUNBOOK.md").exists() and not draft.runbookUrl:
        (target / "RUNBOOK.md").unlink()
    _write(target / "reliability.yaml", _dump(reliability))
    _write(target / "catalog-info.yaml", _dump(catalog))
    return []


def load_draft(platform: Platform, name: str) -> tuple[Draft | None, str | None]:
    """Turn the files of one service back into form values."""
    target = folder(platform, name)
    rel_file = target / "reliability.yaml"
    if not rel_file.exists():
        svc = platform.services.get(name)
        where = svc.file if svc else "no file"
        return None, f"{name} is defined in {where}; edit that file directly"
    try:
        rdoc = yaml.safe_load(rel_file.read_text(encoding="utf-8")) or {}
        cdoc = {}
        if (target / "catalog-info.yaml").exists():
            docs = list(yaml.safe_load_all((target / "catalog-info.yaml").read_text(encoding="utf-8")))
            cdoc = next((d for d in docs if d and d.get("kind") == "Component"), {}) or {}
    except yaml.YAMLError as exc:
        return None, f"cannot parse the service files: {str(exc).splitlines()[0]}"
    spec, cspec = rdoc.get("spec", {}) or {}, cdoc.get("spec", {}) or {}
    if spec.get("adapter") == "demo":
        return None, "packaged demo services are not editable from the form"
    slo = spec.get("slo", {}) or {}
    runbook = spec.get("runbook") or ""
    text = ""
    if runbook and "://" not in runbook and (target / runbook).exists():
        text = (target / runbook).read_text(encoding="utf-8")
        runbook = ""
    avail = slo.get("availability")
    return Draft(
        name=name,
        description=(cdoc.get("metadata", {}) or {}).get("description", ""),
        owner=str(cspec.get("owner", "")).split("/")[-1].removeprefix("group:"),
        system=str(cspec.get("system", "") or ""),
        lifecycle=cspec.get("lifecycle", "production") if cspec.get("lifecycle") in ("production", "experimental", "deprecated") else "production",
        dependsOn=list(cspec.get("dependsOn", []) or []),
        criticality=spec.get("criticality", "") or "",
        profile=spec.get("profile", ""),
        endpoints=Endpoints(**{k: v for k, v in (spec.get("endpoints", {}) or {}).items() if k in Endpoints.model_fields}),
        prometheus=PromDraft(**{k: v for k, v in (spec.get("prometheus", {}) or {}).items() if k in PromDraft.model_fields}),
        sloAvailability=None if avail is None else round(float(avail) * 100, 4),
        sloWindow=slo.get("window", "5m"),
        timeoutMs=(spec.get("resilience", {}) or {}).get("timeoutMs"),
        rtoSeconds=(spec.get("recovery", {}) or {}).get("rtoSeconds"),
        rpo=(spec.get("recovery", {}) or {}).get("rpo", "") or "",
        runbookUrl=runbook,
        runbookText=text,
        dashboard=spec.get("dashboard", "") or "",
    ), None


def remove(platform: Platform, name: str) -> str | None:
    """Move a service folder to .trash/ so it can be restored by hand."""
    target = folder(platform, name)
    if not (target / "reliability.yaml").exists():
        return "only services stored in services/<name>/ can be removed here"
    trash = platform.root / ".trash" / f"{name}-{time.strftime('%Y%m%d-%H%M%S')}"
    trash.parent.mkdir(exist_ok=True)
    os.replace(target, trash)
    return None
