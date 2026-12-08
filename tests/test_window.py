import unittest
from unittest.mock import patch

from prometheus_client import CollectorRegistry

from services import window


class TrafficWindowTests(unittest.TestCase):
    def test_mixed_outcomes_age_out_after_120_seconds(self):
        registry = CollectorRegistry()
        gauge = window.Gauge
        with (
            patch.object(window, "Gauge", side_effect=lambda *a: gauge(*a, registry=registry)),
            patch.object(window.time, "monotonic") as clock,
        ):
            clock.return_value = 100.0
            sample = window.TrafficWindow()
            sample.observe(200, 0.020)
            sample.observe(500, 0.600)
            clock.return_value = 101.0
            sample.observe(202, 0.031)
            sample.publish()
            self.assertEqual(registry.get_sample_value("bank_window_requests", {"outcome": "failed"}), 1)
            self.assertEqual(registry.get_sample_value("bank_window_requests", {"outcome": "accepted"}), 2)
            self.assertEqual(
                registry.get_sample_value("bank_window_request_seconds_bucket", {"le": "+Inf"}), 3
            )
            clock.return_value = 220.2
            sample.publish()
            self.assertEqual(registry.get_sample_value("bank_window_requests", {"outcome": "failed"}), 0)
            self.assertEqual(registry.get_sample_value("bank_window_requests", {"outcome": "accepted"}), 1)
