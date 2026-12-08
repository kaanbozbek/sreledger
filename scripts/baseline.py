"""Run inside the private control container to gather real, current experiment evidence."""

import sys
import time

import httpx

base = "http://localhost:8000"
client = httpx.Client(base_url=base, timeout=10)
services = list(client.get("/state").json()["experiments"])
for name in sys.argv[1:] or sorted(services):
    for scenario in ("latency", "unavailable", "restart"):
        r = client.post("/run", json={"service": name, "scenario": scenario, "seconds": 4})
        r.raise_for_status()
        run_id = r.json()["id"]
        for _ in range(90):
            state = client.get("/state").json()
            result = next((r for r in state["experiments"][name] if r["id"] == run_id), None)
            if result:
                print(name, scenario, result["status"], flush=True)
                break
            time.sleep(1)
        else:
            raise TimeoutError(run_id)
