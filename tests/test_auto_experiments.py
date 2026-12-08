"""Scheduling rule for the baseline experiments the control container runs by itself."""

import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from chaos import control


def report(scenario, status, hours_ago):
    ended = datetime.now(timezone.utc) - timedelta(hours=hours_ago)
    return {"scenario": scenario, "status": status, "ended": ended.isoformat()}


class Due(unittest.TestCase):
    def due(self, reports, scenario="latency"):
        with mock.patch.object(control, "history", return_value=reports):
            return control.due("payment-service", scenario)

    def test_no_history_runs(self):
        self.assertTrue(self.due([]))

    def test_fresh_result_is_kept(self):
        self.assertFalse(self.due([report("latency", "FAIL", 1)]))

    def test_old_result_is_refreshed(self):
        self.assertTrue(self.due([report("latency", "PASS", 13)]))

    def test_other_scenarios_do_not_count(self):
        self.assertTrue(self.due([report("restart", "PASS", 1)]))

    def test_recent_error_is_not_retried_immediately(self):
        self.assertFalse(self.due([report("latency", "ERROR", 0.1)]))
        self.assertTrue(self.due([report("latency", "ERROR", 1)]))


if __name__ == "__main__":
    unittest.main()
