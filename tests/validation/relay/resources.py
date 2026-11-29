"""Two cgroup v2 counters from one disposable test browser."""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

CGROUP = Path("/sys/fs/cgroup")


class Counters(BaseHTTPRequestHandler):
    def do_GET(self):
        usage = dict(
            row.split() for row in (CGROUP / "cpu.stat").read_text().splitlines()
        )
        body = json.dumps(
            {
                "cpu_us": int(usage["usage_usec"]),
                "memory": int((CGROUP / "memory.current").read_text()),
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


HTTPServer(("0.0.0.0", 9100), Counters).serve_forever()
