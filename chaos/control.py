"""Private experiment coordinator. Targets come exclusively from packaged profiles."""

import asyncio
import json
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import httpx
import psycopg
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Gauge, generate_latest
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from reliability.collect import BOOT_ID

PROFILES = {p.parent.name: json.loads(p.read_text()) for p in Path("services").glob("*/profile.json")}
SCENARIOS = json.loads(Path("chaos/experiments/scenarios.json").read_text())
current = None
background = None
lock = asyncio.Lock()
client: httpx.AsyncClient


def stamp():
    return datetime.now(timezone.utc).isoformat()


def db(sql, params=(), fetch=False):
    with psycopg.connect(connect_timeout=3) as conn:
        cursor = conn.execute(sql, params)
        return cursor.fetchall() if fetch else None


def history(name):
    return [
        row[0]
        for row in db(
            "SELECT report FROM lab_experiments WHERE service=%s ORDER BY revision DESC LIMIT 100",
            (name,),
            True,
        )
    ]


@asynccontextmanager
async def lifespan(_):
    global client
    client = httpx.AsyncClient(timeout=3, trust_env=False)
    db(
        "CREATE TABLE IF NOT EXISTS lab_experiments (id uuid PRIMARY KEY, service text NOT NULL, started timestamptz NOT NULL, report jsonb NOT NULL)"
    )
    db("ALTER TABLE lab_experiments ADD COLUMN IF NOT EXISTS revision bigserial")
    yield
    if background and not background.done():
        current["stop"].set()
        await background
    await client.aclose()


app = FastAPI(lifespan=lifespan)


def origin(name):
    if name not in PROFILES:
        raise HTTPException(404, "Unknown lab service")
    return f"http://{name}:8000"


async def set_fault(name, mode, seconds=1):
    r = await client.post(origin(name) + "/internal/fault", json={"mode": mode, "seconds": seconds})
    r.raise_for_status()


async def sample(name, seconds, stop, workers=1, abort_on_loss=False):
    start = time.monotonic()
    durations = []
    codes = []
    aborted = False

    async def probe():
        nonlocal aborted
        while time.monotonic() - start < seconds and not stop.is_set() and not aborted:
            tick = time.monotonic()
            try:
                r = await client.get(origin(name) + "/v1/" + PROFILES[name]["route"])
                code = r.status_code
            except httpx.HTTPError:
                code = 0
            codes.append(code)
            durations.append(time.monotonic() - tick)
            if abort_on_loss and len(codes) >= 8 and all(c < 200 or c >= 400 for c in codes[-8:]):
                aborted = True
            await asyncio.sleep(0.08)

    await asyncio.gather(*(probe() for _ in range(workers)))
    count = len(codes)
    durations.sort()
    return {
        "requests": count,
        "availability": sum(200 <= c < 400 for c in codes) / count if count else None,
        "p95_ms": round(1000 * durations[max(0, (95 * count + 99) // 100 - 1)], 2) if count else None,
        "seconds": round(time.monotonic() - start, 2),
        "aborted": aborted,
    }


async def evidence(name):
    r = await client.get(origin(name) + "/internal/evidence")
    r.raise_for_status()
    return r.json()


async def wait_for_boot(name, previous, stop):
    start = time.monotonic()
    while time.monotonic() - start < 30 and not stop.is_set():
        try:
            if (await evidence(name))["boot"] != previous:
                return round(time.monotonic() - start, 3)
        except httpx.HTTPError:
            pass
        await asyncio.sleep(0.15)
    return None


async def experiment(name, scenario, seconds, run):
    global current
    stop = run["stop"]
    report = {
        "id": run["id"],
        "started": stamp(),
        "service": name,
        "scenario": scenario,
        "hypothesis": SCENARIOS[scenario]["hypothesis"],
        "success_criteria": SCENARIOS[scenario]["success_criteria"],
        "abort_conditions": SCENARIOS[scenario]["abort_conditions"],
        "cleanup": SCENARIOS[scenario]["cleanup"],
        "duration": seconds,
        "status": "ERROR",
    }
    try:
        before = await evidence(name)
        report["before"] = await sample(name, 1.5, stop)
        if stop.is_set():
            raise RuntimeError("Emergency stop")
        if scenario == "restart":
            r = await client.post(origin(name) + "/internal/restart")
            r.raise_for_status()
        else:
            await set_fault(name, scenario, seconds + 3)
        probes = sample(
            name,
            seconds,
            stop,
            4 if scenario == "load" else 1,
            scenario in {"load", "latency", "unavailable"},
        )
        if scenario == "restart":
            report["during"], report["recovery_seconds"] = await asyncio.gather(
                probes, wait_for_boot(name, before["boot"], stop)
            )
        else:
            report["during"] = await probes
        await set_fault(name, "healthy")
        report["after"] = await sample(name, 1.5, stop)
        after = await evidence(name)
        report["observed_retries"] = after["retries"] - before["retries"]
        report["observed_short_circuits"] = after["short_circuits"] - before["short_circuits"]
        report["graceful"] = (
            after["previous_shutdown"] == before["boot"] and after["boot"] != before["boot"]
        )
        stable = all((report[p]["availability"] or 0) >= 0.95 for p in ("before", "after"))
        during = report["during"]["availability"]
        if scenario == "restart":
            deadline = PROFILES[name]["rto_seconds"]
            elapsed = report["recovery_seconds"]
            passed = bool(deadline and report["graceful"] and elapsed is not None and elapsed <= deadline)
        elif scenario == "http500":
            passed = during == 0
        else:
            passed = during is not None and during >= 0.95
        report["status"] = "PASS" if stable and passed else "FAIL"
        if report["during"]["aborted"]:
            report["reason"] = "Aborted after eight consecutive unsuccessful probes"
    except Exception as exc:
        report["reason"] = str(exc)
    finally:
        try:
            await set_fault(name, "healthy")
        except httpx.HTTPError:
            report["reason"] = "Cleanup could not reach the service. Fault TTL limits exposure."
            report["status"] = "ERROR"
        if stop.is_set():
            report["status"] = "STOPPED"
        report["ended"] = stamp()
        report["ended_tick"] = time.monotonic()
        report["boot_id"] = BOOT_ID
        try:
            db(
                "INSERT INTO lab_experiments (id,service,started,report) VALUES (%s,%s,%s,%s)",
                (report["id"], name, report["started"], Jsonb(report)),
            )
        finally:
            current = None


class Run(BaseModel):
    service: str
    scenario: Literal["latency", "unavailable", "restart", "http500", "load"]
    seconds: int = Field(12, ge=3, le=60)


@app.get("/health")
async def health():
    return {"ready": True}


@app.get("/metrics")
async def metrics():
    registry = CollectorRegistry()
    success = Gauge(
        "lab_probe_success",
        "HTTP probe returned a successful status",
        ["service", "endpoint"],
        registry=registry,
    )

    async def probe(name, endpoint):
        try:
            r = await client.get(origin(name) + "/" + endpoint, timeout=2)
            value = int(r.is_success)
        except httpx.HTTPError:
            value = 0
        success.labels(name, endpoint).set(value)

    await asyncio.gather(*(probe(n, endpoint) for n in PROFILES for endpoint in ("health", "ready")))
    return Response(generate_latest(registry), media_type=CONTENT_TYPE_LATEST)


@app.get("/state")
async def state():
    return {
        "active": {k: v for k, v in current.items() if k != "stop"} if current else None,
        "scenarios": SCENARIOS,
        "experiments": {n: history(n) for n in PROFILES},
    }


@app.post("/run")
async def run(spec: Run):
    global current, background
    origin(spec.service)
    async with lock:
        if current:
            raise HTTPException(409, "An experiment is already running")
        current = {
            "id": str(uuid.uuid4()),
            "service": spec.service,
            "scenario": spec.scenario,
            "stop": asyncio.Event(),
        }
        background = asyncio.create_task(experiment(spec.service, spec.scenario, spec.seconds, current))
        return {"id": current["id"]}


@app.post("/stop")
async def stop():
    if current:
        current["stop"].set()
    results = await asyncio.gather(*(set_fault(n, "healthy") for n in PROFILES), return_exceptions=True)
    return {"restored": [n for n, r in zip(PROFILES, results, strict=True) if not isinstance(r, Exception)]}


@app.post("/config/{name}/{action}")
async def config(name: str, action: Literal["enable", "restore"]):
    r = await client.post(origin(name) + "/internal/slo/" + action)
    r.raise_for_status()
    return r.json()


@app.post("/reset")
async def reset():
    restored = await stop()
    if background and not background.done():
        await background
    for name in PROFILES:
        await config(name, "restore")
    return restored


@app.get("/evidence/{name}")
async def facts(name: str):
    from reliability.collect import collect

    origin(name)
    return await collect(client, name, PROFILES[name], history(name))
