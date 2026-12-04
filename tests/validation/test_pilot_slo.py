import json
import unittest

from pilot_slo import summarize


class PilotSloTests(unittest.TestCase):
    def test_denominators_duplicates_deadline_and_redaction(self):
        probes = [
            {"time": t, "status": code, "ok": code == 200}
            for t, code in [(1, 200), (4, 503), (61, 200), (181, 200)]
        ]
        logs = [
            {
                "time": 1000,
                "route": "/api/v1/session",
                "msg": "request",
                "status": code,
                "body": "private fixture",
            }
            for code in [200, 201, 404, 429, 503]
        ]
        for outcome, ms in [
            ("ok", 700),
            ("empty", 12001),
            ("invalid", 20),
            ("busy", 2),
            ("timeout", 12000),
        ]:
            logs.append(
                {
                    "time": 2000,
                    "msg": "speech_operation",
                    "operation": "transcribe",
                    "outcome": outcome,
                    "ms": ms,
                }
            )
        result = summarize(probes, logs, 0, 3)
        self.assertEqual(
            result["availability"],
            {
                "scheduled": 3,
                "healthy": 1,
                "failed": 1,
                "missing": 1,
                "duplicates": 1,
                "met_99_5_percent": False,
            },
        )
        self.assertEqual(result["api"]["valid"], 3)
        self.assertFalse(result["api"]["below_one_percent_5xx"])
        self.assertEqual(result["speech"]["transcribe"]["eligible"], 4)
        self.assertEqual(result["speech"]["transcribe"]["response_p95_ms"], 12001)
        self.assertIsNone(result["speech"]["synthesize"]["met_98_percent"])
        self.assertNotIn("private fixture", json.dumps(result))

    def test_healthy_and_unknown_windows(self):
        logs = [
            {"time": 1000, "route": "/api/v1/session", "msg": "request", "status": 200}
        ]
        row = {"status": 200, "time": 1, "ok": True}
        self.assertTrue(summarize([row], logs, 0, 1)["api"]["below_one_percent_5xx"])
        empty = summarize([], [], 0, 10080)
        self.assertIsNone(empty["api"]["below_one_percent_5xx"])
        self.assertEqual(empty["availability"]["missing"], 10080)
