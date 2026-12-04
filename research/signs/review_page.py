"""Render the self-contained research UI without loading an inference runtime."""

import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "apps" / "web" / "public"
WEB_SOURCE = ROOT / "apps" / "web" / "src"


def data_uri(path, mime):
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def script_json(value):
    # Keep corpus text inside the inert JSON element even if it contains markup.
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")


def render_player(panel):
    template = Path(__file__).with_name("review.html").read_text(encoding="utf-8")
    fonts = PUBLIC / "fonts" / "manrope"
    font_css = re.sub(
        r"url\(['\" ]*\./([\w-]+\.woff2)['\" ]*\)",
        lambda match: f"url({data_uri(fonts / match[1], 'font/woff2')})",
        (fonts / "fonts.css").read_text(encoding="utf-8"),
    )
    license_text = (fonts / "OFL.txt").read_text(encoding="utf-8")
    catalogue = json.loads((WEB_SOURCE / "messages.json").read_text(encoding="utf-8"))
    normalised_template = " ".join(template.split())
    strings = {
        key: value for key, value in catalogue.items() if key in normalised_template
    }
    return (
        template.replace("/*__FONTS__*/", f"/*{license_text}*/\n{font_css}")
        .replace(
            "/*__TOKENS__*/", (WEB_SOURCE / "tokens.css").read_text(encoding="utf-8")
        )
        .replace("__LOGO__", data_uri(PUBLIC / "brand" / "icon-192.png", "image/png"))
        .replace('"__STRINGS__"', script_json(strings))
        .replace('"__PANEL__"', script_json(panel))
        .encode()
    )
