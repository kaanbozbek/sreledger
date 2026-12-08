"""Integration tests for fixed targets, load, stop, config presets and live probes."""

import json
import subprocess
import time
from urllib.error import HTTPError

from client import api, until


def internal(service, path):
    return json.loads(
        subprocess.check_output(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                "control",
                "python",
                "-c",
                "import httpx,sys; r=httpx.get('http://'+sys.argv[1]+':8000'+sys.argv[2]); print(r.text)",
                service,
                path,
            ]
        )
    )


try:
    api("reliability/run", {"service": "outside-lab", "scenario": "http500", "seconds": 4})
except HTTPError as error:
    assert error.code == 404
else:
    raise AssertionError("Experiment target allowlist was bypassed")

assert internal("payment-service", "/ready")["ready"]
assert "detail" in internal("notification-service", "/ready")
assert api("reliability/config/customer-service/enable", {})["target"] == 0.99
assert internal("customer-service", "/internal/evidence")["slo"] == 0.99
assert api("reliability/config/customer-service/restore", {})["target"] is None
run = api("reliability/run", {"service": "payment-service", "scenario": "load", "seconds": 4})["id"]


def report(run_id):
    return next(
        (r for r in api("reliability/chaos")["experiments"]["payment-service"] if r["id"] == run_id), None
    )


load = until(lambda: report(run))
assert load["status"] == "PASS"
assert (
    load["during"]["requests"] / load["during"]["seconds"]
    > load["before"]["requests"] / load["before"]["seconds"]
)
run = api("reliability/run", {"service": "payment-service", "scenario": "latency", "seconds": 30})["id"]
time.sleep(3)
api("reliability/stop", {})
assert until(lambda: report(run))["status"] == "STOPPED"
assert internal("payment-service", "/internal/evidence")["mode"] == "healthy"
assert len(api("reliability/reset", {})["restored"]) == 6
verified = api("reliability/run", {"service": "payment-service", "scenario": "latency", "seconds": 4})["id"]
assert until(lambda: report(verified))["status"] == "PASS"
print("PASS allowlist, health and readiness, config remediation, load increase, emergency stop and reset")
