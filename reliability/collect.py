"""Gather observations. The Tech Insights JSON engine evaluates the encoded facts."""

import asyncio
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
import yaml

PROM = "http://prometheus:9090"
UNKNOWN, NA = -1, -2
BOOT_ID = Path("/proc/sys/kernel/random/boot_id").read_text().strip()


async def get(client, url, **params):
    try:
        return await client.get(url, params=params, timeout=3)
    except httpx.HTTPError:
        return None


async def number(client, query, at=None):
    response = await get(client, PROM + "/api/v1/query", query=query, **({"time": at} if at else {}))
    if response is None or not response.is_success:
        return None
    try:
        samples = response.json()["data"]["result"]
        if len(samples) != 1:
            return None
        stamp, raw = samples[0]["value"]
        value = float(raw)
        return value if abs((at or time.time()) - stamp) <= 25 and math.isfinite(value) else None
    except (ValueError, IndexError, KeyError, TypeError):
        return None


def recent(history, scenario):
    for report in history:
        if report["scenario"] == scenario:
            if report.get("boot_id") == BOOT_ID and "ended_tick" in report:
                seconds = time.monotonic() - report["ended_tick"]
            else:
                seconds = (
                    datetime.now(timezone.utc) - datetime.fromisoformat(report["ended"])
                ).total_seconds()
            return report if 0 <= seconds < 86400 else None
    return None


async def collect(client, name, p, history):
    local = f"http://{name}:8000"
    selector = '{service="' + name + '"}'
    targets = await get(client, PROM + "/api/v1/targets")
    active_targets = (
        targets.json()["data"]["activeTargets"] if targets is not None and targets.is_success else []
    )
    target_state = next((t for t in active_targets if t["labels"].get("service") == name), {})
    last_scrape = target_state.get("lastScrape")
    # Query one completed scrape consistently, even across a Docker VM wall-clock step.
    at = (
        datetime.fromisoformat(last_scrape.replace("Z", "+00:00")).timestamp() + 0.01
        if last_scrape
        else None
    )
    total = f"sum(bank_window_requests{selector})"
    failures = f'sum(bank_window_requests{{service="{name}",outcome="failed"}})'
    queries = {
        "up": "up" + selector,
        "scraped": "timestamp(up" + selector + ")",
        "heartbeat": "bank_scrape_monotonic_seconds" + selector,
        "rate": f"{total} / max(bank_window_seconds{selector})",
        "errors": f"{failures} / ({total} > 0)",
        "histogram": f"histogram_quantile(0.95,sum by(le)(bank_window_request_seconds_bucket{selector}))",
    }
    raw = await asyncio.gather(
        *(number(client, q, at) for q in queries.values()),
        *(get(client, local + path) for path in ["/health", "/ready", "/metrics", "/internal/evidence"]),
        get(client, PROM + "/api/v1/rules"),
    )
    series = dict(zip(queries, raw[: len(queries)], strict=True))
    health, ready, metrics, live, alerts = raw[len(queries) :]
    tick = series["heartbeat"]
    recent_payload = tick is not None and 0 <= time.monotonic() - tick <= 20
    fresh = recent_payload or (series["scraped"] is not None and 0 <= time.time() - series["scraped"] <= 20)
    valid = recent_payload and target_state.get("health") == "up" and series["up"] == 1
    signal = live.json() if live is not None and live.is_success else {}
    facts = {}
    notes = {}

    def record(key, value, evidence, source):
        facts[key] = UNKNOWN if value is None else int(value)
        notes[key] = {"source": source, "evidence": str(evidence)}

    for key, response, url in [
        ("health", health, "/health"),
        ("ready", ready, "/ready"),
        ("metrics", metrics, "/metrics"),
    ]:
        present = response.is_success if response is not None else None
        if key == "metrics" and present:
            present = "bank_request_seconds" in response.text
        record(
            key,
            present,
            f"GET {url}: {response.status_code if response is not None else 'unreachable'}",
            "runtime",
        )
    record(
        "scrape",
        series["up"] == 1 if fresh else None,
        f"up={series['up']}, scrape timestamp={series['scraped']}",
        "Prometheus",
    )
    for k in ("rate", "errors", "histogram"):
        v = series[k] if valid else None
        record(k, True if v is not None else None, f"{queries[k]} = {v}", "Prometheus")
    target = signal.get("slo")
    record(
        "slo",
        0 < target < 1 if target is not None else False if signal else None,
        f"effective target={target}",
        "configuration",
    )
    errors = series["errors"] if valid and (series["rate"] or 0) > 0 else None
    sli = 1 - errors if errors is not None else None
    budget = errors / (1 - target) if errors is not None and target and 0 < target < 1 else None
    record("sli", True if sli is not None else None, f"2m success fraction={sli}", "Prometheus")
    record(
        "objective",
        sli >= target if sli is not None and target else None,
        f"availability={sli}, target={target}",
        "Prometheus",
    )
    record("budget", True if budget is not None else None, f"2m budget consumed={budget}", "Prometheus")
    try:
        log = json.loads(signal.get("last_log") or "null")
    except ValueError:
        log = {}
    record(
        "logs",
        isinstance(log, dict) and all(k in log for k in ("service", "code", "elapsed_ms"))
        if signal.get("last_log") and 0 <= time.monotonic() - signal.get("last_logged_at", 0) <= 30
        else None,
        signal.get("last_log"),
        "emitted log",
    )
    loaded = None
    if alerts is not None and alerts.is_success:
        loaded = any(
            r.get("labels", {}).get("service") == name and r.get("type") == "alerting"
            for group in alerts.json()["data"]["groups"]
            for r in group["rules"]
        )
    record("alert", loaded, f"loaded service-specific alert={loaded}", "Prometheus rules API")
    record("timeout", bool(p["timeout_ms"]), f"outbound deadline ms={p['timeout_ms']}", "configuration")
    for check, scenario, field in [
        ("latencyTest", "latency", "status"),
        ("failureTest", "unavailable", "status"),
        ("retry", "unavailable", "observed_retries"),
        ("breaker", "unavailable", "observed_short_circuits"),
        ("shutdown", "restart", "graceful"),
        ("recovery", "restart", "status"),
    ]:
        result = recent(history, scenario)
        value = result.get(field) if result and result["status"] in ("PASS", "FAIL") else None
        passed = value == "PASS" if field == "status" else bool(value and value > 0)
        record(
            check,
            passed if value is not None else None,
            f"{scenario} {result['id'] if result else 'no fresh run'}: {field}={value}",
            "local experiment",
        )
    deployment = yaml.safe_load(Path("deployment.yml").read_text())["services"][name]
    record(
        "resources",
        bool(deployment.get("mem_limit") and deployment.get("cpus")),
        f"Compose CPU={deployment.get('cpus')}, memory={deployment.get('mem_limit')}",
        "deployment manifest",
    )
    probe = deployment.get("healthcheck", {})
    record(
        "healthcheck", bool(probe.get("test") and not probe.get("disable")), probe, "deployment manifest"
    )
    runbook = Path("services", name, "RUNBOOK.md")
    doc = runbook.read_text() if runbook.exists() else ""
    record(
        "runbook",
        "## Recovery" in doc,
        f"{runbook}: recovery instructions present={'## Recovery' in doc}",
        "documentation",
    )
    record(
        "dependencies", p["dependency"] in doc, f"{runbook}: dependency {p['dependency']}", "documentation"
    )
    record("procedure", "## Recovery" in doc, f"{runbook} recovery section", "documentation")
    record("rto", bool(p["rto_seconds"]), f"RTO seconds={p['rto_seconds']}", "configuration")
    rpo = p["rpo"]
    record(
        "rpo", NA if isinstance(rpo, str) and rpo.startswith("N/A:") else bool(rpo), rpo, "configuration"
    )
    return {
        "facts": facts,
        "notes": notes,
        "operator": p["operator"],
        "availability": sli,
        "budget": budget,
        "target": target,
        "dependency": p["dependency"],
    }
