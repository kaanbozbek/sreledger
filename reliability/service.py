"""Read-only evidence collector used by the Backstage fact retriever.

It never writes to services: it only issues GET requests to destinations the
operator allowed. Configuration is reloaded when any environment file changes,
so adding a service needs no restart and no code change.
"""

from __future__ import annotations

import asyncio
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, HTTPException, Query

from reliability.config import load_platform
from reliability.engine import evaluate

PLATFORM = Path(os.environ.get("SRELEDGER_PLATFORM", "/lab/environment/platform.yaml"))
PROFILES = Path(os.environ.get("SRELEDGER_PROFILES", "/app/reliability/profiles"))
CHECKS = Path(os.environ.get("SRELEDGER_CHECKS", "/app/reliability/rules/checks.json"))

_state = {"signature": None, "platform": None, "checked": 0.0, "prom": None}
client: httpx.AsyncClient


def _signature():
    root = PLATFORM.parent
    files = [PLATFORM, *PROFILES.glob("*.yaml"), *root.rglob("*.yaml"), *root.rglob("*.yml")]
    return tuple(sorted((str(f), f.stat().st_mtime_ns) for f in files if f.exists()))


def current():
    now = time.monotonic()
    if _state["platform"] is None or now - _state["checked"] > 3:
        _state["checked"] = now
        sig = _signature()
        if sig != _state["signature"]:
            _state["platform"] = load_platform(PLATFORM, PROFILES, CHECKS)
            _state["signature"] = sig
            for issue in _state["platform"].issues:
                print("config issue:", issue, flush=True)
    return _state["platform"]


@asynccontextmanager
async def lifespan(_):
    global client
    client = httpx.AsyncClient(timeout=4, trust_env=False, follow_redirects=False)
    current()
    yield
    await client.aclose()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/services")
async def services():
    p = current()
    return [{"name": s.name, "profile": s.profile, "adapter": s.adapter} for s in p.services.values()]


@app.get("/evidence/{name}")
async def evidence(name: str, dependsOn: str = Query("", max_length=4000)):
    p = current()
    service = p.services.get(name)
    if service is None:
        raise HTTPException(404, "No ServiceReliability file defines this service")
    deps = [d.rsplit("/", 1)[-1] for d in dependsOn.split(",") if d.strip()]
    return await evaluate(p, service, client, deps)


async def _prometheus_reachable(p):
    if not p.prometheus.url:
        return None
    cached = _state["prom"]
    if cached and time.monotonic() - cached[0] < 15 and cached[1] == p.prometheus.url:
        return cached[2]
    headers = {"Authorization": f"Bearer {p.prometheus.token}"} if p.prometheus.token else {}
    try:
        r = await client.get(p.prometheus.url.rstrip("/") + "/-/ready", headers=headers, timeout=p.prometheus.timeout)
        ok = r.is_success
    except httpx.HTTPError:
        ok = False
    _state["prom"] = (time.monotonic(), p.prometheus.url, ok)
    return ok


def _host(url):
    if not url:
        return None
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.hostname}" + (f":{parts.port}" if parts.port else "")


@app.get("/status")
async def status():
    """Environment summary for the portal. Contains no secret values."""
    p = current()
    prom_ok, = await asyncio.gather(_prometheus_reachable(p))
    return {
        "environment": p.name,
        "mode": p.mode,
        "file": p.file,
        "readOnly": not p.chaos_enabled,
        "integrations": {
            "prometheus": {"configured": bool(p.prometheus.url), "reachable": prom_ok, "url": _host(p.prometheus.url)},
            "grafana": {"configured": bool(p.grafana_url), "url": _host(p.grafana_url)},
            "chaos": {"enabled": p.chaos_enabled},
        },
        "network": {"allow": p.allow},
        "profiles": [
            {"id": x.id, "version": x.version, "description": x.description, "checks": len(x.checks),
             "gates": x.gates, "bands": x.bands, "file": x.file}
            for x in p.profiles.values()
        ],
        "services": [
            {"name": s.name, "profile": s.profile, "file": s.file, "window": s.slo_window, "target": s.slo_target}
            for s in p.services.values()
        ],
        "issues": [i.as_dict() for i in p.issues],
    }


# ---------- Service form (portal "Add service") ----------
# Writes only configuration files inside the environment directory. It never
# starts experiments, sends load or changes the services themselves.

from dataclasses import replace as _replace  # noqa: E402

from reliability import manage  # noqa: E402


def _owners(header: str | None):
    return None if header is None else {x for x in header.split(",") if x}


@app.get("/manage")
async def manage_info():
    p = current()
    blocked = manage.writable(p)
    return {
        "enabled": blocked is None,
        "reason": blocked,
        "mode": p.mode,
        "profiles": [{"id": x.id, "version": x.version, "description": x.description} for x in p.profiles.values()],
        "allow": p.allow,
        "prometheus": bool(p.prometheus.url),
        "editable": sorted(n for n in p.services if (manage.folder(p, n) / "reliability.yaml").exists()
                           and p.services[n].adapter != "demo"),
        # Lab services the form can switch from lab evidence to Prometheus measurement,
        # and those already switched (removing them restores the lab evidence).
        "convertible": manage.convertible(p),
        "converted": manage.converted(p),
    }


@app.post("/manage/test")
async def manage_test(draft: manage.Draft, owners: str | None = Query(None, max_length=20000)):
    """Validate a draft and run a real, read-only assessment of it without saving."""
    p = current()
    svc, issues, allow, hosts = await manage.build(draft, p, _owners(owners))
    result = None
    if svc is not None:
        deps = [d.split(":", 1)[-1].rsplit("/", 1)[-1] for d in draft.dependsOn]
        result = await evaluate(_replace(p, allow=allow), svc, client, deps)
    return {
        "issues": [i.as_dict() for i in issues],
        "hosts": hosts,
        "result": result,
    }


@app.get("/manage/services/{name}")
async def manage_get(name: str):
    p = current()
    if manage.lab_service(p, name) is not None:
        try:
            r = await client.get(f"{p.control_url.rstrip('/')}/evidence/{name}", timeout=12)
            r.raise_for_status()
            evidence = r.json()
        except (httpx.HTTPError, ValueError):
            evidence = {}  # the form still opens with the bank_* queries filled in
        return manage.lab_draft(p, name, evidence)
    draft, problem = manage.load_draft(p, name)
    if draft is None:
        raise HTTPException(409, problem)
    return draft


@app.put("/manage/services/{name}")
async def manage_put(name: str, draft: manage.Draft, create: bool = Query(False),
                     owners: str | None = Query(None, max_length=20000)):
    p = current()
    blocked = manage.writable(p)
    if blocked:
        raise HTTPException(403, blocked)
    if draft.name != name:
        raise HTTPException(400, "the service name cannot be changed; create a new service instead")
    if (not create and not (manage.folder(p, name) / "reliability.yaml").exists()
            and manage.lab_service(p, name) is None):
        raise HTTPException(404, "no service form file for this service")
    issues = await manage.save(draft, p, create, _owners(owners))
    if issues:
        return {"saved": False, "issues": [i.as_dict() for i in issues]}
    _state["checked"] = 0.0
    print(f"service form: {'created' if create else 'updated'} {name}", flush=True)
    return {"saved": True, "issues": []}


@app.delete("/manage/services/{name}")
async def manage_delete(name: str):
    p = current()
    blocked = manage.writable(p)
    if blocked:
        raise HTTPException(403, blocked)
    problem = manage.remove(p, name)
    if problem:
        raise HTTPException(409, problem)
    _state["checked"] = 0.0
    print(f"service form: removed {name} (moved to .trash/)", flush=True)
    return {"removed": name}
