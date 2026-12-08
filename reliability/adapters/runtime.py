"""Liveness, readiness and metrics endpoints, fetched from the collector."""

PROVIDES = ("health", "ready", "metrics")
SOURCE = "runtime HTTP"


def unavailable(ctx):
    if not ctx.service.endpoints.keys() & {"health", "ready", "metrics"}:
        return f"No runtime endpoints declared in {ctx.service.file} (spec.endpoints)"
    return None


async def run(ctx):
    for key in ("health", "ready"):
        await probe(ctx, key, lambda r: True)
    await probe(ctx, "metrics", exposition)


def exposition(response):
    text = response.text[:200_000]
    return "# TYPE " in text or "# HELP " in text


async def probe(ctx, key, valid):
    url = ctx.service.endpoints.get(key)
    if not url:
        ctx.record(key, None, "not declared", SOURCE, f"spec.endpoints.{key} is not declared in {ctx.service.file}")
        return
    response, error, blocked = await ctx.fetch(url)
    shown = ctx.redact(url)
    if blocked:
        ctx.record(key, None, f"GET {shown}: {error}", SOURCE, f"Blocked by network policy: {error}")
    elif response is None:
        ctx.record(key, False, f"GET {shown}: {error}", SOURCE)
    else:
        ok = response.is_success and valid(response)
        detail = "" if not response.is_success or ok else ", body is not a Prometheus exposition"
        ctx.record(key, ok, f"GET {shown}: HTTP {response.status_code}{detail}", SOURCE)
