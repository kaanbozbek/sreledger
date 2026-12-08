"""Example of a new evidence type: a published OpenAPI document.

Adding it took four pieces, the same four any new adapter needs:
  1. this module (PROVIDES, unavailable, run),
  2. one entry in reliability/adapters/__init__.py REGISTRY,
  3. the check definition "apiSpec" in reliability/rules/checks.json,
  4. the matching Tech Insights rule in backstage/rules.yaml.
Tests: tests/test_platform.py::Adapters.test_openapi_*.
"""

PROVIDES = ("apiSpec",)
SOURCE = "runtime HTTP"


def unavailable(ctx):
    if "openapi" not in ctx.service.endpoints:
        return f"spec.endpoints.openapi is not declared in {ctx.service.file}"
    return None


async def run(ctx):
    url = ctx.service.endpoints["openapi"]
    response, error, blocked = await ctx.fetch(url, limit=2_000_000)
    shown = ctx.redact(url)
    if blocked:
        ctx.record("apiSpec", None, f"GET {shown}: {error}", SOURCE, f"Blocked by network policy: {error}")
        return
    if response is None or not response.is_success:
        detail = error if response is None else f"HTTP {response.status_code}"
        ctx.record("apiSpec", False, f"GET {shown}: {detail}", SOURCE)
        return
    try:
        doc = response.json()
    except ValueError:
        ctx.record("apiSpec", False, f"GET {shown}: body is not JSON", SOURCE)
        return
    version = doc.get("openapi") or doc.get("swagger") if isinstance(doc, dict) else None
    paths = doc.get("paths") if isinstance(doc, dict) else None
    ok = bool(version) and isinstance(paths, dict) and len(paths) > 0
    count = len(paths) if isinstance(paths, dict) else 0
    ctx.record("apiSpec", ok, f"GET {shown}: OpenAPI {version}, {count} paths", SOURCE)
