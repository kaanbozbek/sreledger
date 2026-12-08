"""One process per service. All identifiers and responses are synthetic."""

import asyncio
import json
import os
import signal
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, Header
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest
from pydantic import BaseModel, Field

from services.window import TrafficWindow

NAME = os.environ.get("SERVICE", "payment-service")
ROOT = Path(__file__).parent
RAIL = NAME == "clearing-rail"
profile = {} if RAIL else json.loads((ROOT / NAME / "profile.json").read_text())
state_dir = Path(os.environ.get("STATE_DIR", "/tmp"))
boot = str(uuid.uuid4())
journal = state_dir / f"{NAME}-shutdown"
override = state_dir / f"{NAME}-slo"
previous_shutdown = journal.read_text() if journal.exists() else None
client: httpx.AsyncClient
requests = Counter("bank_requests", "Completed business requests", ["code"])
latency = Histogram("bank_request_seconds", "End-to-end business response time")
calls = Counter("bank_dependency_calls", "Outbound attempts", ["dependency", "outcome"])
dep_latency = Histogram("bank_dependency_seconds", "Outbound attempt duration", ["dependency"])
target = Gauge("bank_slo_target", "Availability objective on the demo window")
ready_gauge = Gauge("bank_ready", "Readiness probe implemented and accepting traffic")
phase = Gauge("bank_fault_active", "Bounded injected fault active")
window = TrafficWindow()
mode = "healthy"
expires = 0.0
sequence = 0
open_until = 0.0
consecutive = 0
stats = {"retries": 0, "short_circuits": 0}
last_log = None
last_logged_at = 0.0


def slo():
    return 0.99 if override.exists() else profile.get("slo")


@asynccontextmanager
async def lifespan(_):
    global client
    client = httpx.AsyncClient(timeout=2, trust_env=False)
    ready_gauge.set(int(profile.get("ready", False)))
    yield
    await client.aclose()
    journal.write_text(boot)


app = FastAPI(title=NAME, lifespan=lifespan)


class Fault(BaseModel):
    mode: Literal["healthy", "latency", "http500", "unavailable", "load"]
    seconds: int = Field(30, ge=1, le=120)


def active():
    return mode if time.monotonic() < expires else "healthy"


@app.get("/health")
async def health():
    return {"service": NAME, "boot": boot}


@app.get("/internal/lookup")
async def lookup(x_lab_delay: str = Header("")):
    if x_lab_delay == "500":
        await asyncio.sleep(0.5)
    return {"reference": "SYN-042", "source": NAME}


if not RAIL:
    if profile["ready"]:

        @app.get("/ready")
        async def ready():
            return {"ready": True}

    if profile["metrics"]:

        @app.get("/metrics")
        async def metrics():
            window.publish()
            phase.set(int(active() != "healthy"))
            target.set(slo() if slo() is not None else float("nan"))
            return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    @app.post("/internal/fault")
    async def fault(spec: Fault):
        global mode, expires, open_until, consecutive
        mode, expires = spec.mode, time.monotonic() + spec.seconds
        open_until = consecutive = 0
        return {"mode": active(), "seconds": spec.seconds}

    @app.post("/internal/slo/{action}")
    async def configure(action: Literal["enable", "restore"]):
        if action == "enable":
            override.write_text("0.99")
        else:
            override.unlink(missing_ok=True)
        return {"target": slo()}

    @app.post("/internal/restart")
    async def restart():
        asyncio.get_running_loop().call_later(0.25, os.kill, os.getpid(), signal.SIGTERM)
        return {"previous_boot": boot}

    @app.get("/internal/evidence")
    async def evidence():
        return {
            "boot": boot,
            "previous_shutdown": previous_shutdown,
            "slo": slo(),
            "mode": active(),
            "last_log": last_log,
            "last_logged_at": last_logged_at,
            **stats,
        }

    async def downstream():
        global open_until, consecutive
        if profile["breaker"] and open_until > time.monotonic():
            stats["short_circuits"] += 1
            return False
        dependency = profile["dependency"]
        port = 8099 if active() == "unavailable" else 8000
        for attempt in range(1 + profile["retries"]):
            if attempt:
                stats["retries"] += 1
            try:
                with dep_latency.labels(dependency).time():
                    reply = await client.get(
                        f"http://{dependency}:{port}/internal/lookup",
                        headers={"x-lab-delay": "500" if active() == "latency" else ""},
                        timeout=(profile["timeout_ms"] or 2000) / 1000,
                    )
                    reply.raise_for_status()
                calls.labels(dependency, "ok").inc()
                consecutive = 0
                return True
            except httpx.HTTPError:
                calls.labels(dependency, "error").inc()
        consecutive += 1
        if profile["breaker"] and consecutive >= 2:
            open_until = time.monotonic() + 2
        return False

    @app.get("/v1/" + profile["route"])
    async def business():
        global sequence, last_log, last_logged_at
        start = time.monotonic()
        sequence += 1
        number = sequence
        await asyncio.sleep(profile["base_latency_ms"] / 1000)
        every = profile["failure_every"]
        if active() == "http500" or (every and number % every == 0):
            code = 500
        elif await downstream():
            code = 200
        else:
            code = 202 if profile["defer"] else 503
        elapsed = time.monotonic() - start
        requests.labels(str(code)).inc()
        latency.observe(elapsed)
        window.observe(code, elapsed)
        outcome = {200: "completed", 202: "deferred", 500: "injected-error", 503: "dependency-unavailable"}[
            code
        ]
        event = {
            "service": NAME,
            "event": "business_request",
            "code": code,
            "elapsed_ms": round(1000 * elapsed, 2),
        }
        last_log = json.dumps(event) if profile["structured"] else f"{NAME} returned {code}"
        last_logged_at = time.monotonic()
        print(last_log, flush=True)
        return JSONResponse(
            {"id": f"SYN-{number}", "operation": profile["route"], "outcome": outcome}, status_code=code
        )
