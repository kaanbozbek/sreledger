"""A small non-banking HTTP service used to prove that SRE Ledger works with any service.

Standard library only. It exposes /healthz, /readyz, /metrics, /openapi.json and /v1/quotes.
Its counter is called shipping_http_requests_total (not bank_*), so the platform must use the
queries declared in reliability.yaml. Set ERROR_RATE (0..1) to make a share of quotes fail.
Run with --traffic URL to generate requests against another instance instead of serving.
"""

import json
import os
import random
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NAME = os.environ.get("SERVICE_NAME", "shipping-api")
PREFIX = os.environ.get("METRIC_PREFIX", "shipping")
ERROR_RATE = float(os.environ.get("ERROR_RATE", "0.02"))
BUCKETS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0)
LOCK = threading.Lock()
COUNTS: dict[tuple[str, str], int] = {}
HIST = {"buckets": [0] * len(BUCKETS), "sum": 0.0, "count": 0}
OPENAPI = {
    "openapi": "3.0.3",
    "info": {"title": NAME, "version": "1.0.0"},
    "paths": {"/v1/quotes": {"get": {"responses": {"200": {"description": "Quote"}, "503": {"description": "Carrier down"}}}}},
}


def observe(route, code, seconds):
    with LOCK:
        COUNTS[(route, str(code))] = COUNTS.get((route, str(code)), 0) + 1
        if route == "/v1/quotes":
            for i, b in enumerate(BUCKETS):
                if seconds <= b:
                    HIST["buckets"][i] += 1
            HIST["sum"] += seconds
            HIST["count"] += 1


def exposition():
    c = f"{PREFIX}_http_requests_total"
    h = f"{PREFIX}_request_duration_seconds"
    lines = [f"# HELP {c} Requests served.", f"# TYPE {c} counter"]
    with LOCK:
        for (route, code), n in sorted(COUNTS.items()):
            lines.append(f'{c}{{route="{route}",code="{code}"}} {n}')
        lines += [f"# HELP {h} Quote latency.", f"# TYPE {h} histogram"]
        for b, n in zip(BUCKETS, HIST["buckets"], strict=True):
            lines.append(f'{h}_bucket{{le="{b}"}} {n}')
        lines.append(f'{h}_bucket{{le="+Inf"}} {HIST["count"]}')
        lines.append(f"{h}_sum {HIST['sum']}")
        lines.append(f"{h}_count {HIST['count']}")
    return "\n".join(lines) + "\n"


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, ctype="application/json"):
        data = body.encode() if isinstance(body, str) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        start = time.perf_counter()
        path = self.path.split("?", 1)[0]
        if path == "/healthz":
            code, body = 200, {"status": "ok"}
        elif path == "/readyz":
            code, body = 200, {"ready": True}
        elif path == "/metrics":
            return self.send(200, exposition(), "text/plain; version=0.0.4")
        elif path == "/openapi.json":
            code, body = 200, OPENAPI
        elif path == "/v1/quotes":
            time.sleep(random.uniform(0.002, 0.03))
            failed = random.random() < ERROR_RATE
            code, body = (503, {"error": "carrier unavailable"}) if failed else (200, {"price": 12.5, "currency": "EUR"})
        else:
            code, body = 404, {"error": "not found"}
        observe(path if code != 404 else "other", code, time.perf_counter() - start)
        self.send(code, body)

    def log_message(self, *args):
        pass


def traffic(target, interval):
    while True:
        try:
            urllib.request.urlopen(target, timeout=2).read()
        except Exception:  # 503 responses and outages are expected
            pass
        time.sleep(interval)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--traffic":
        traffic(sys.argv[2], float(os.environ.get("TRAFFIC_INTERVAL", "0.2")))
    port = int(os.environ.get("PORT", "8080"))
    print(f"{NAME} listening on :{port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
