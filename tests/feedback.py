"""Observe real HTTP 500s, loss of SLO points, recovery and score history."""

import time

from client import api, check, payment, until


def main():
    api("reliability/refresh", {})
    healthy = until(lambda: s if (s := payment()) and check(s, "objective") == "PASS" else None)
    print("Baseline", healthy["timestamp"], healthy["score"], healthy["availability"], flush=True)
    run = api("reliability/run", {"service": "payment-service", "scenario": "http500", "seconds": 60})["id"]
    try:
        time.sleep(14)
        api("reliability/refresh", {})
        last_request = time.monotonic()

        def degraded_sample():
            nonlocal last_request
            if time.monotonic() - last_request >= 15:
                api("reliability/refresh", {})
                last_request = time.monotonic()
            sample = payment()
            if (
                sample
                and int(sample["revision"]) > int(healthy["revision"])
                and check(sample, "objective") == "FAIL"
                and sample["score"] < healthy["score"]
            ):
                return sample
            return None

        degraded = until(degraded_sample, 150)
        print("Degraded", degraded["timestamp"], degraded["score"], degraded["availability"], flush=True)
        until(
            lambda: any(
                r["id"] == run and r["status"] == "PASS" and r["during"]["availability"] == 0
                for r in api("reliability/chaos")["experiments"]["payment-service"]
            )
        )

        def recovered_sample():
            nonlocal last_request
            if time.monotonic() - last_request >= 15:
                api("reliability/refresh", {})
                last_request = time.monotonic()
            s = payment()
            if (
                s
                and int(s["revision"]) > int(degraded["revision"])
                and check(s, "objective") == "PASS"
                and s["score"] >= healthy["score"]
            ):
                return s
            return None

        recovered = until(recovered_sample, 240)
        assert any(float(p["score"]) == degraded["score"] for p in recovered["history"])
        print(
            "PASS baseline, fault, recovery:",
            healthy["score"],
            degraded["score"],
            recovered["score"],
            "SLIs",
            healthy["availability"],
            degraded["availability"],
            recovered["availability"],
        )
    finally:
        api("reliability/stop", {})


if __name__ == "__main__":
    main()
