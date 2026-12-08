"""Values a team declares in its ServiceReliability file.

A missing declaration fails the check: the evidence is the file itself, so
"not written down" is a real answer, not missing telemetry.
"""

PROVIDES = ("slo", "timeout", "rto", "rpo")
SOURCE = "configuration"


def unavailable(ctx):
    return None


async def run(ctx):
    s = ctx.service
    ctx.record("slo", s.slo_target is not None, f"spec.slo.availability = {s.slo_target} over {s.slo_window}", SOURCE)
    ctx.record("timeout", bool(s.timeout_ms), f"spec.resilience.timeoutMs = {s.timeout_ms}", SOURCE)
    ctx.record("rto", bool(s.rto_seconds), f"spec.recovery.rtoSeconds = {s.rto_seconds}", SOURCE)
    if isinstance(s.rpo, str) and s.rpo.startswith("N/A:"):
        ctx.record("rpo", "N/A", s.rpo, SOURCE, s.rpo[4:].strip())
    else:
        ctx.record("rpo", bool(s.rpo), f"spec.recovery.rpo = {s.rpo}", SOURCE)
