"""Own-environment acceptance test with the non-banking shipping-api example.

Runs in isolated Compose projects (sreledger-acceptance and sreledger-acceptance-infra) with
their own volumes and ports 28007/28080, so the demo and any real environment are untouched.
At the end it removes only those two projects (pass --keep to leave them running).

    python tests/acceptance_own.py
"""

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
import client  # noqa: E402

PROJECT = "sreledger-acceptance"
INFRA = "sreledger-acceptance-infra"
NETWORK = "sreledger-acceptance-net"
PORT = 28007
SECRET = "acceptance-secret-7c1f9e"
ENV = ROOT / "build" / "acceptance" / "environment"
EXAMPLE = ROOT / "examples" / "shipping-api"
client.BASE = f"http://127.0.0.1:{PORT}"
RESULTS = []


def step(text):
    print(f"\n== {text}", flush=True)


def ok(text):
    RESULTS.append(text)
    print(f"PASS {text}", flush=True)


def run(*args, env=None):
    subprocess.run(args, check=True, env={**os.environ, "MSYS_NO_PATHCONV": "1", **(env or {})})


def infra(*args):
    run("docker", "compose", "-p", INFRA, "-f", str(EXAMPLE / "compose.yaml"), *args, env={"EXAMPLE_NETWORK": NETWORK})


def lab_own(action):
    run(sys.executable, str(ROOT / "scripts" / "lab.py"), "own", action, "--env", str(ENV), "--project", PROJECT)


def status_of(path, body=None):
    req = urllib.request.Request(
        client.BASE + "/api/" + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + client.token(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def overview():
    return {s["name"]: s for s in client.api("reliability/overview")}


def checks(service):
    return {c["id"]: c for c in service["checks"]}


def refreshed(predicate, timeout=240):
    """Ask for a fresh assessment until predicate(overview) holds."""
    started = time.monotonic()
    last = None
    while time.monotonic() - started < timeout:
        try:
            client.api("reliability/refresh", {})
            last = overview()
            if predicate(last):
                return last
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(5)
    raise AssertionError(f"condition not met in {timeout}s; last overview: {json.dumps(last)[:1500]}")


def prepare():
    if ENV.exists():
        shutil.rmtree(ENV)
    shutil.copytree(EXAMPLE / "environment", ENV, ignore=shutil.ignore_patterns(".env"))
    platform = (ENV / "platform.yaml").read_text()
    platform = platform.replace("# bearerToken: ${PROMETHEUS_BEARER_TOKEN}", "bearerToken: ${PROMETHEUS_BEARER_TOKEN}")
    (ENV / "platform.yaml").write_text(platform)
    (ENV / ".env").write_text(
        f"POSTGRES_PASSWORD=acceptance-db-{os.getpid()}\nPORTAL_PORT={PORT}\nUI_PORT=28080\n"
        f"SRELEDGER_NETWORK={NETWORK}\nPROMETHEUS_BEARER_TOKEN={SECRET}\n"
    )


def main():
    keep = "--keep" in sys.argv
    prepare()
    step("start the example infrastructure (no banking image, no bank_* metrics, no Chaos Lab)")
    infra("up", "-d", "--build")
    step("start SRE Ledger in own mode")
    lab_own("up")
    try:
        verify()
    finally:
        if not keep:
            step("remove the acceptance projects (only their own containers and volumes)")
            run("docker", "compose", "-p", PROJECT, "-f", str(ROOT / "compose.own.yaml"), "--profile", "bundled-db",
                "--profile", "ui", "down", "--volumes", env={"SRELEDGER_ENV_DIR": str(ENV), "POSTGRES_PASSWORD": "x"})
            infra("--profile", "second-service", "down", "--volumes")
    print(f"\n{len(RESULTS)} acceptance checks passed")


def verify():
    step("1. only shipping-api appears, with its catalog owner")
    entities = client.until(lambda: (e := client.api("catalog/entities?filter=kind=component")) and e, 180)
    names = sorted(e["metadata"]["name"] for e in entities)
    assert names == ["shipping-api"], names
    data = refreshed(lambda o: "shipping-api" in o and o["shipping-api"]["checks"])
    assert list(data) == ["shipping-api"], list(data)
    svc = data["shipping-api"]
    assert svc["owner"] == "group:default/shipping-team", svc["owner"]
    assert checks(svc)["owner"]["status"] == "PASS"
    status = client.api("reliability/status")
    assert status["mode"] == "own" and status["readOnly"] is True and status["issues"] == [], status
    ok("only shipping-api is listed and its owner is group:default/shipping-team")

    step("2. /healthz passes on a real HTTP response")
    health = checks(svc)["health"]
    assert health["status"] == "PASS" and "/healthz: HTTP 200" in health["evidence"], health
    assert health["source"] and health["evaluated"], health
    ok(f"health PASS: {health['evidence']}")

    step("3. availability comes from real traffic in Prometheus")
    data = refreshed(lambda o: checks(o["shipping-api"])["sli"]["status"] == "PASS")
    svc = data["shipping-api"]
    c = checks(svc)
    assert c["rate"]["status"] == "PASS" and "shipping_http_requests_total" in c["rate"]["evidence"], c["rate"]
    assert "bank_" not in json.dumps(svc)
    avail = svc["availability"]
    assert avail is not None and 0.9 < avail < 1.0, avail  # ERROR_RATE=0.02 gives about 0.98
    before = svc
    ok(f"availability {avail:.4f} from shipping_http_requests_total; score {svc['score']} coverage {svc['coverage']}")

    step("4. cut Prometheus: related checks go UNKNOWN, coverage drops, health keeps working")
    infra("stop", "prometheus")
    data = refreshed(lambda o: checks(o["shipping-api"])["scrape"]["status"] == "UNKNOWN")
    svc = data["shipping-api"]
    c = checks(svc)
    related = ["scrape", "rate", "errors", "histogram", "sli", "objective", "budget", "alert"]
    assert all(c[k]["status"] == "UNKNOWN" for k in related), {k: c[k]["status"] for k in related}
    assert all(c[k]["reason"] for k in related), {k: c[k]["reason"] for k in related}
    assert c["health"]["status"] == "PASS", c["health"]
    assert svc["coverage"] < before["coverage"], (svc["coverage"], before["coverage"])
    assert svc["score"] < before["score"], (svc["score"], before["score"])
    assert svc["availability"] is None, svc["availability"]
    caps = {x["id"]: x["status"] for x in svc["capabilities"]}
    assert caps["prometheus"] == "unavailable" and caps["runtime"] == "measured", caps
    degraded = svc
    ok(f"Prometheus down: {len(related)} checks UNKNOWN ({c['scrape']['reason']}); coverage "
       f"{before['coverage']} -> {svc['coverage']}, score {before['score']} -> {svc['score']}; health still PASS")

    step("5. reconnect Prometheus: recovery is shown and the earlier result stays in history")
    infra("start", "prometheus")
    data = refreshed(lambda o: checks(o["shipping-api"])["sli"]["status"] == "PASS"
                     and o["shipping-api"]["coverage"] == before["coverage"])
    svc = data["shipping-api"]
    scores = [float(h["score"]) for h in svc["history"]]
    assert float(degraded["score"]) in scores, scores
    assert scores[-1] == float(svc["score"]) and scores[-1] > float(degraded["score"]), scores
    assert svc["availability"] is not None
    ok(f"recovered to score {svc['score']} coverage {svc['coverage']}; history keeps {len(scores)} "
       f"assessments including the degraded {degraded['score']}")

    step("6. a second service needs no code change")
    infra("--profile", "second-service", "up", "-d")
    shutil.copytree(EXAMPLE / "extra" / "label-printer", ENV / "services" / "label-printer")
    data = refreshed(lambda o: "label-printer" in o and checks(o["label-printer"]).get("health", {}).get("status") == "PASS"
                     and checks(o["label-printer"])["sli"]["status"] == "PASS", timeout=300)
    lp = data["label-printer"]
    assert lp["owner"] == "group:default/shipping-team"
    assert sorted(data) == ["label-printer", "shipping-api"], sorted(data)
    ok(f"label-printer appeared without a restart or code change: score {lp['score']} coverage {lp['coverage']}")

    step("7. demo fault injection is impossible in own mode")
    code, body = status_of("reliability/chaos")
    assert code == 200 and body["enabled"] is False, (code, body)
    for path, payload in [("reliability/run", {"scenario": "latency", "target": "shipping-api"}),
                          ("reliability/stop", {}), ("reliability/reset", {}),
                          ("reliability/config/shipping-api/latency", {})]:
        code, body = status_of(path, payload)
        assert code == 403, (path, code, body)
    ok("chaos reports enabled=false and run/stop/reset/config answer 403")

    step("secrets never reach the browser, evidence or logs")
    blobs = [json.dumps(client.api("reliability/overview")), json.dumps(client.api("reliability/status")),
             json.dumps(client.api("catalog/entities"))]
    logs = subprocess.run(["docker", "compose", "-p", PROJECT, "-f", str(ROOT / "compose.own.yaml"), "logs"],
                          capture_output=True, text=True, env={**os.environ, "SRELEDGER_ENV_DIR": str(ENV),
                                                               "POSTGRES_PASSWORD": "x"}).stdout
    assert all(SECRET not in b for b in blobs) and SECRET not in logs
    ok("the Prometheus token is absent from API responses and container logs")


if __name__ == "__main__":
    main()
