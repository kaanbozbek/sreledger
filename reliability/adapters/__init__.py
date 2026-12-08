"""Evidence adapters.

An adapter turns one kind of evidence (an HTTP endpoint, a Prometheus series,
a declared value, a document) into facts named after supported checks. Facts
are integers understood by the Tech Insights rules: 1 passed, 0 failed,
-1 unknown (no usable evidence), -2 not applicable with a stated reason.

Configuring a supported check needs no code: list it in a ScoringProfile and
declare the inputs its adapter reads. A new kind of evidence needs an adapter:
see docs/EXTENDING.md and reliability/adapters/openapi.py for the smallest
complete example.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Awaitable, Callable

from reliability.adapters import declared, documentation, openapi, prometheus, runtime


@dataclass(frozen=True)
class Adapter:
    id: str
    label: str
    provides: tuple[str, ...]
    # Returns None when the adapter can run for this service, otherwise why not.
    unavailable: Callable[["object"], str | None]
    run: Callable[["object"], Awaitable[None]]


REGISTRY: list[Adapter] = [
    Adapter("runtime", "Runtime endpoints", runtime.PROVIDES, runtime.unavailable, runtime.run),
    Adapter("prometheus", "Prometheus telemetry", prometheus.PROVIDES, prometheus.unavailable, prometheus.run),
    Adapter("declared", "Declared configuration", declared.PROVIDES, declared.unavailable, declared.run),
    Adapter("documentation", "Runbook", documentation.PROVIDES, documentation.unavailable, documentation.run),
    Adapter("openapi", "API specification", openapi.PROVIDES, openapi.unavailable, openapi.run),
]

# Evidence that only the packaged demo produces, and evidence Backstage itself
# supplies. Listed so the portal can say what is and is not measured.
OTHER_CAPABILITIES = [
    ("catalog", "Backstage catalog", ("owner", "criticality"), None),
    (
        "experiments",
        "Resilience experiments",
        ("latencyTest", "failureTest", "retry", "breaker", "shutdown", "recovery"),
        "Needs the Chaos Lab, which only targets the packaged demo services",
    ),
    (
        "deployment",
        "Deployment manifest",
        ("resources", "healthcheck"),
        "Needs a deployment-manifest adapter; only the demo's Compose reader exists",
    ),
    (
        "logs",
        "Structured log sample",
        ("logs",),
        "Needs a log adapter; only the demo's in-process log sample exists",
    ),
]


def capability_groups():
    groups = [(a.id, a.label, a.provides) for a in REGISTRY]
    groups += [(cid, label, provides) for cid, label, provides, _ in OTHER_CAPABILITIES]
    return groups
