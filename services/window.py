"""A bounded, one-second resolution window of actual business observations."""

import bisect
import time
from collections import deque
from dataclasses import dataclass, field

from prometheus_client import Gauge

BOUNDS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, float("inf"))


@dataclass
class Second:
    tick: int
    total: int = 0
    failed: int = 0
    buckets: list[int] = field(default_factory=lambda: [0] * len(BOUNDS))


class TrafficWindow:
    def __init__(self):
        self.start = time.monotonic()
        self.samples: deque[Second] = deque(maxlen=120)
        self.requests = Gauge(
            "bank_window_requests", "Business outcomes in the current two-minute window", ["outcome"]
        )
        self.duration = Gauge("bank_window_seconds", "Elapsed observable seconds, capped at 120")
        self.histogram = Gauge(
            "bank_window_request_seconds_bucket", "Cumulative latency buckets in the current window", ["le"]
        )
        self.heartbeat = Gauge(
            "bank_scrape_monotonic_seconds", "Linux monotonic time when this exposition was prepared"
        )

    def observe(self, code, elapsed):
        second = int(time.monotonic())
        if not self.samples or self.samples[-1].tick != second:
            self.samples.append(Second(second))
        slot = self.samples[-1]
        slot.total += 1
        slot.failed += int(code >= 500)
        slot.buckets[bisect.bisect_left(BOUNDS, elapsed)] += 1

    def publish(self):
        now = time.monotonic()
        while self.samples and self.samples[0].tick <= int(now) - 120:
            self.samples.popleft()
        total = sum(s.total for s in self.samples)
        failed = sum(s.failed for s in self.samples)
        self.requests.labels("accepted").set(total - failed)
        self.requests.labels("failed").set(failed)
        self.duration.set(max(0.001, min(120, now - self.start)))
        accumulated = 0
        for index, upper in enumerate(BOUNDS):
            accumulated += sum(s.buckets[index] for s in self.samples)
            self.histogram.labels("+Inf" if upper == float("inf") else str(upper)).set(accumulated)
        self.heartbeat.set(now)
