import time
import unittest
from datetime import datetime, timedelta, timezone

import httpx

from reliability.collect import number, recent


class Observations(unittest.IsolatedAsyncioTestCase):
    async def query(self, rows):
        transport = httpx.MockTransport(lambda _: httpx.Response(200, json={"data": {"result": rows}}))
        async with httpx.AsyncClient(transport=transport) as client:
            return await number(client, "up")

    async def test_missing_ambiguous_or_nonfinite_telemetry(self):
        for rows in [
            [],
            [{"value": [time.time(), "NaN"]}],
            [{"value": [time.time() - 120, "1"]}],
            [{"value": [time.time(), "1"]}] * 2,
        ]:
            self.assertIsNone(await self.query(rows))

    async def test_zero_is_real_evidence(self):
        self.assertEqual(await self.query([{"value": [time.time(), "0"]}]), 0)

    def test_experiment_freshness_and_latest_failure(self):
        now = datetime.now(timezone.utc)
        old = {"scenario": "latency", "status": "PASS", "ended": (now - timedelta(days=2)).isoformat()}
        self.assertIsNone(recent([old], "latency"))
        failed = {**old, "status": "FAIL", "ended": now.isoformat()}
        self.assertEqual(recent([failed, old], "latency"), failed)
