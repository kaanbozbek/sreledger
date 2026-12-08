"""Traffic, errors, latency and availability from a Prometheus HTTP API.

All freshness is judged by Prometheus itself (time() - timestamp(up)), so the
collector's clock never decides whether telemetry is current.
"""

import math

import httpx

from reliability.config import DEFAULT_QUERIES

PROVIDES = ("scrape", "rate", "errors", "histogram", "sli", "objective", "budget", "alert")
SOURCE = "Prometheus"


def unavailable(ctx):
    if not ctx.platform.prometheus.url:
        return "Prometheus integration is not configured (spec.integrations.prometheus.url in platform.yaml)"
    if not ctx.service.selector:
        return f"spec.prometheus.selector is not declared in {ctx.service.file}"
    return None


async def query(ctx, promql):
    """Return (state, value): ok with a finite number, empty, or error with a message."""
    prom = ctx.platform.prometheus
    headers = {"Authorization": f"Bearer {prom.token}"} if prom.token else {}
    try:
        r = await ctx.client.get(
            prom.url.rstrip("/") + "/api/v1/query", params={"query": promql}, headers=headers, timeout=prom.timeout
        )
    except httpx.HTTPError as exc:
        return "error", f"unreachable ({type(exc).__name__})"
    if not r.is_success:
        return "error", f"HTTP {r.status_code}"
    try:
        result = r.json()["data"]["result"]
    except (ValueError, KeyError, TypeError):
        return "error", "malformed response"
    if not result:
        return "empty", None
    if len(result) != 1:
        return "error", f"{len(result)} series; the query must aggregate to one"
    try:
        value = float(result[0]["value"][1])
    except (ValueError, KeyError, IndexError, TypeError):
        return "error", "malformed sample"
    return ("ok", value) if math.isfinite(value) else ("empty", None)


async def run(ctx):
    svc, prom = ctx.service, ctx.platform.prometheus
    sel = svc.selector
    render = lambda q: q.replace("$selector", sel).replace("$window", svc.slo_window)  # noqa: E731
    up_q, age_q = f"min(up{{{sel}}})", f"max(time() - timestamp(up{{{sel}}}))"
    up_state, up = await query(ctx, up_q)
    if up_state == "error":
        reason = f"Prometheus {up}"
        for key in PROVIDES:
            ctx.record(key, None, f"{up_q}: {up}", SOURCE, reason)
        return
    age_state, age = await query(ctx, age_q)
    if up_state == "empty":
        scrape = None
        reason = f"No scrape target matches {{{sel}}}"
    elif age_state != "ok" or age > prom.max_staleness:
        scrape = None
        reason = f"Last scrape is older than {prom.max_staleness}s"
    else:
        scrape, reason = up == 1, None
    ctx.record("scrape", scrape, f"{up_q} = {up}, scrape age = {age}s", SOURCE, reason)
    if scrape is not True:
        for key in PROVIDES[1:-1]:
            ctx.record(key, None, "requires a healthy, recent scrape", SOURCE, reason or "Scrape target is down")
        await alert(ctx)
        return
    q = {k: render(svc.queries.get(k, DEFAULT_QUERIES[k])) for k in DEFAULT_QUERIES}
    (rs, requests), (es, errors), (ls, p95) = [await query(ctx, q[k]) for k in ("requests", "errors", "latencyP95")]
    ctx.record("rate", rs == "ok" or None, f"{q['requests']} = {requests}", SOURCE, _why(rs, requests, "requests"))
    if es == "empty" and rs == "ok":
        errors, es = 0.0, "ok"  # no error series yet: zero errors observed, not missing data
    ctx.record("errors", es == "ok" or None, f"{q['errors']} = {errors}", SOURCE, _why(es, errors, "errors"))
    ctx.record("histogram", ls == "ok" or None, f"{q['latencyP95']} = {p95}", SOURCE, _why(ls, p95, "latency"))
    sli = None
    if rs == "ok" and es == "ok" and requests > 0:
        sli = min(1.0, max(0.0, 1 - errors / requests))
    target = svc.slo_target
    why = None if sli is not None else ("No requests in the window" if rs == "ok" else "Request or error rate unknown")
    ctx.record("sli", sli is not None or None, f"{svc.slo_window} success fraction = {sli}", SOURCE, why)
    ctx.availability = sli
    if target is None:
        missing = f"spec.slo.availability is not declared in {svc.file}"
        ctx.record("objective", None, "no target", SOURCE, missing)
        ctx.record("budget", None, "no target", SOURCE, missing)
    else:
        ctx.record("objective", sli >= target if sli is not None else None,
                   f"availability = {sli}, target = {target}", SOURCE, why)
        budget = (1 - sli) / (1 - target) if sli is not None else None
        ctx.budget = budget
        ctx.record("budget", budget is not None or None, f"{svc.slo_window} budget consumed = {budget}", SOURCE, why)
    await alert(ctx)


def _why(state, value, what):
    if state == "ok":
        return None
    if state == "empty":
        return f"The {what} query returned no data; check the metric name and selector"
    return f"The {what} query failed: {value}"


async def alert(ctx):
    prom, svc = ctx.platform.prometheus, ctx.service
    headers = {"Authorization": f"Bearer {prom.token}"} if prom.token else {}
    try:
        r = await ctx.client.get(prom.url.rstrip("/") + "/api/v1/rules", params={"type": "alert"},
                                 headers=headers, timeout=prom.timeout)
        groups = r.json()["data"]["groups"] if r.is_success else None
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        groups = None
    if groups is None:
        ctx.record("alert", None, "rules API unavailable", "Prometheus rules API", "Prometheus rules API unavailable")
        return
    names = [rule.get("name") for g in groups for rule in g.get("rules", [])
             if rule.get("labels", {}).get(svc.alert_label) == svc.name]
    ctx.record("alert", bool(names), f"alerting rules with {svc.alert_label}={svc.name}: {names or 'none'}",
               "Prometheus rules API")
