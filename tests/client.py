"""Stdlib-only acceptance client. Credentials stay in process memory."""

import json
import time
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:17007"
PROM = "http://127.0.0.1:19090"
GRAFANA = "http://127.0.0.1:13001"
NAMES = {
    "payment-service",
    "authentication-service",
    "order-service",
    "notification-service",
    "customer-service",
    "legacy-integration-service",
}


def http(url, body=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(
        url, headers=headers, data=None if body is None else json.dumps(body).encode()
    )
    with urllib.request.urlopen(req, timeout=40) as response:
        return json.load(response)


def token():
    return http(BASE + "/api/auth/guest/refresh")["backstageIdentity"]["token"]


def api(path, body=None):
    return http(BASE + "/api/" + path, body, token())


def until(action, timeout=180):
    expires = time.monotonic() + timeout
    last = None
    while time.monotonic() < expires:
        try:
            value = action()
            if value:
                return value
        except (OSError, ValueError, KeyError) as exc:
            last = str(exc)
        time.sleep(3)
    raise AssertionError(f"Timed out waiting for {action.__name__}: {last}")


def payment():
    return next((s for s in api("reliability/overview") if s["name"] == "payment-service"), {})


def check(s, key):
    return next(c["status"] for c in s["checks"] if c["id"] == key)
