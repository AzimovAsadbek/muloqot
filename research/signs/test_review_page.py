"""Offline interface rendering uses the same brand assets and preserves reviewed text."""

import json
import re
import unittest

from review_page import render_player


class ReviewPageTests(unittest.TestCase):
    def test_portable_player_keeps_annotations_and_localisation(self):
        row = {
            "id": "qa-01",
            "reference": "Salam <nümunə>",
            "candidate": "Salam",
            "glosses": [],
            "correct": False,
            "media": "sample.webm",
        }
        page = render_player([row]).decode()
        panels = re.search(
            r'<script id="panel" type="application/json">(.*?)</script>',
            page,
            re.DOTALL,
        )
        strings = re.search(
            r'<script id="translations" type="application/json">(.*?)</script>',
            page,
            re.DOTALL,
        )
        self.assertEqual(json.loads(panels[1]), [row])
        self.assertNotIn("<nümunə>", panels[1])
        self.assertEqual(json.loads(strings[1])["Videoni topish"]["ru"], "Найти видео")
        self.assertIn("data:image/png;base64,", page)
        self.assertIn("data:font/woff2;base64,", page)
        self.assertNotIn("__TOKENS__", page)
