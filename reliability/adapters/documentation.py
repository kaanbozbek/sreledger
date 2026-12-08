"""Runbook presence, recovery procedure and documented catalog dependencies."""

import re

PROVIDES = ("runbook", "procedure", "dependencies")
SOURCE = "documentation"
RECOVERY = re.compile(r"^#{1,6}\s*recovery\b", re.IGNORECASE | re.MULTILINE)


def unavailable(ctx):
    return None


async def run(ctx):
    s = ctx.service
    if not s.runbook:
        missing = f"spec.runbook is not declared in {s.file}"
        for key in PROVIDES:
            if key == "dependencies" and not ctx.dependencies:
                ctx.record(key, "N/A", "no dependsOn relations in the catalog", SOURCE, "No catalog dependencies")
            else:
                ctx.record(key, False, missing, SOURCE)
        return
    text, where = None, s.runbook
    if "://" in s.runbook:
        response, error, blocked = await ctx.fetch(s.runbook, limit=1_000_000)
        where = ctx.redact(s.runbook)
        if blocked or response is None or not response.is_success:
            detail = error if response is None else f"HTTP {response.status_code}"
            for key in PROVIDES:
                ctx.record(key, None, f"GET {where}: {detail}", SOURCE, f"Runbook unreadable: {detail}")
            return
        text = response.text
    else:
        path = (s.base / s.runbook).resolve()
        try:
            text = path.read_text(encoding="utf-8")[:1_000_000]
        except OSError:
            text = None
    ctx.record("runbook", text is not None, f"{where}: {'readable' if text is not None else 'missing'}", SOURCE)
    text = text or ""
    ctx.record("procedure", bool(RECOVERY.search(text)), f"{where}: '## Recovery' section present", SOURCE)
    if not ctx.dependencies:
        ctx.record("dependencies", "N/A", "no dependsOn relations in the catalog", SOURCE, "No catalog dependencies")
    else:
        missing = [d for d in ctx.dependencies if d not in text]
        ctx.record("dependencies", not missing,
                   f"{where}: catalog dependencies {ctx.dependencies}, not mentioned {missing}", SOURCE)
