"""Sample a health read or summarize a UTC pilot window without retaining conversation content."""

import argparse
import http.client
import json
import math
import sys
import time
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit


def sample(origin):
    url = urlsplit(origin)
    if (
        url.username
        or url.password
        or not url.hostname
        or url.path not in ("", "/")
        or url.query
        or url.fragment
    ):
        raise ValueError("Supply an origin without credentials, paths or query")
    if url.scheme == "https":
        client = http.client.HTTPSConnection(url.hostname, url.port, timeout=5)
    elif url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1"):
        client = http.client.HTTPConnection(url.hostname, url.port, timeout=5)
    else:
        raise ValueError("Use HTTPS or a loopback HTTP origin")
    started, clock = int(time.time()), time.monotonic()
    status, ok = 0, False
    try:
        client.request("GET", "/healthz", headers={"Accept": "application/json"})
        response = client.getresponse()
        status = response.status
        if status == 200:
            ok = json.loads(response.read(1024)).get("status") == "ok"
    except (OSError, http.client.HTTPException, ValueError, AttributeError):
        pass
    finally:
        client.close()
    return {
        "time": started,
        "status": status,
        "ok": ok,
        "ms": round((time.monotonic() - clock) * 1000),
    }


def p95(items):
    return sorted(items)[math.ceil(0.95 * len(items)) - 1] if items else None


def summarize(probes, logs, start, minutes):
    if not 1 <= minutes <= 10080 or start % 60:
        raise ValueError("Use a minute-aligned window of 1–10080 minutes")
    end = start + minutes * 60
    slots, repeated = {}, 0
    for row in probes:
        if not start <= row["time"] < end:
            continue
        slot = int((row["time"] - start) // 60)
        repeated += slot in slots
        slots[slot] = (
            slots.get(slot, True) and row["ok"] is True and row["status"] == 200
        )
    passed = sum(slots.values())
    api = Counter()
    voice = {op: (Counter(), []) for op in ("transcribe", "synthesize")}
    for row in logs:
        timestamp = row.get("time")
        if (
            not isinstance(timestamp, (int, float))
            or not start <= timestamp / 1000 < end
        ):
            continue
        if row.get("msg") == "request" and str(row.get("route", "")).startswith(
            "/api/v1/"
        ):
            code = row.get("status")
            if type(code) is int and 200 <= code < 600:
                api[
                    "5xx"
                    if code >= 500
                    else "429"
                    if code == 429
                    else "4xx"
                    if code >= 400
                    else "success"
                ] += 1
        elif row.get("msg") == "speech_operation" and row.get("operation") in voice:
            counts, latency = voice[row["operation"]]
            outcome = row.get("outcome")
            ms = row.get("ms")
            if (
                outcome
                not in ("ok", "empty", "invalid", "busy", "timeout", "unavailable")
                or type(ms) is not int
                or ms < 0
            ):
                raise ValueError("Invalid speech operation")
            counts[outcome] += 1
            if outcome in ("ok", "empty"):
                latency.append(ms)
                if ms <= 12000:
                    counts["within_deadline"] += 1
    valid = api["success"] + api["5xx"]
    workers = {}
    for op, (counts, durations) in voice.items():
        eligible = sum(
            counts[k] for k in ("ok", "empty", "busy", "timeout", "unavailable")
        )
        workers[op] = {
            "outcomes": dict(counts),
            "eligible": eligible,
            "response_p95_ms": p95(durations),
            "met_98_percent": counts["within_deadline"] / eligible >= 0.98
            if eligible
            else None,
        }
    return {
        "availability": {
            "scheduled": minutes,
            "healthy": passed,
            "failed": len(slots) - passed,
            "missing": minutes - len(slots),
            "duplicates": repeated,
            "met_99_5_percent": passed / minutes >= 0.995,
        },
        "api": {
            "counts": dict(api),
            "valid": valid,
            "below_one_percent_5xx": api["5xx"] / valid < 0.01 if valid else None,
        },
        "speech": workers,
    }


def rows(path):
    if path:
        with path.open() as stream:
            for line in stream:
                if line.strip():
                    yield json.loads(line)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("sample").add_argument("origin")
    report = sub.add_parser("report")
    report.add_argument("--samples", required=True, type=Path)
    report.add_argument("--logs", type=Path)
    report.add_argument(
        "--start", required=True, help="ISO 8601 start minute, with timezone"
    )
    report.add_argument("--minutes", type=int, default=10080)
    args = parser.parse_args()
    if args.command == "sample":
        result = sample(args.origin)
        print(json.dumps(result))
        sys.exit(0 if result["ok"] else 2)
    # Pilot operators may use the system Python 3.9, which requires a numeric offset.
    start = datetime.fromisoformat(args.start.replace("Z", "+00:00"))  # noqa: FURB162
    if start.tzinfo is None or start.microsecond or start.second:
        parser.error("Use the beginning of a minute and an explicit UTC offset")
    result = summarize(
        rows(args.samples), rows(args.logs), int(start.timestamp()), args.minutes
    )
    print(json.dumps(result, indent=2))
    targets = [
        result["availability"]["met_99_5_percent"],
        result["api"]["below_one_percent_5xx"],
        *(v["met_98_percent"] for v in result["speech"].values()),
    ]
    sys.exit(2 if False in targets else 0)
