"""Send one incoming message to the isolated screen-reader room using its real invite."""

import http.cookiejar
import json
import ssl
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib

ORIGIN = "https://room.test:8443"


def invitation(node):
    try:
        if node.get_name() == "Taklif havolasi" and node.get_text_iface():
            value = Atspi.Text.get_text(node, 0, -1)
            if value and value.startswith(ORIGIN + "/join#"):
                return value
        for i in range(node.get_child_count()):
            found = invitation(node.get_child_at_index(i))
            if found:
                return found
    except GLib.Error:
        return None
    return None


def main():
    import uuid

    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
        urllib.request.HTTPSHandler(
            context=ssl.create_default_context(cafile="/lab-ca.pem")
        ),
    )

    def post(path, body):
        req = urllib.request.Request(
            ORIGIN + "/api/v1" + path,
            json.dumps(body).encode(),
            headers={"Origin": ORIGIN, "Content-Type": "application/json"},
        )
        with opener.open(req, timeout=10) as response:
            return json.load(response)

    for _ in range(50):
        link = invitation(Atspi.get_desktop(0))
        if link:
            break
        time.sleep(0.2)
    if not link or not link.startswith(ORIGIN + "/join#"):
        raise RuntimeError("Test invitation unavailable")
    post("/guests", {"name": "Sinovchi", "consent": True})
    room = post("/rooms/join", {"invite": urlsplit(link).fragment})["room"]["id"]
    Path("/tmp/peer-ready").touch()
    for _ in range(300):
        if Path("/tmp/send-now").exists():
            post(
                "/rooms/" + room + "/messages",
                {
                    "body": "Xabar yetib keldi",
                    "kind": "text",
                    "clientId": str(uuid.uuid4()),
                },
            )
            return
        time.sleep(0.2)
    raise TimeoutError("Keyboard check did not return to room")


if __name__ == "__main__":
    main()
