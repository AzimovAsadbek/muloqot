import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from evaluate import edits, evaluate, words


class SpeechScoring(unittest.TestCase):
    def test_uzbek_apostrophes_and_word_edits(self):
        self.assertEqual(
            words("Oʻgʻil, TOG‘ va maʼno."), ["o'g'il", "tog'", "va", "ma'no"]
        )
        self.assertEqual(edits(["bir", "ikki"], ["bir", "uch", "to'rt"]), 2)
        self.assertEqual(edits(["salom"], []), 1)

    def test_separate_reference_errors_from_confidence_and_empty_results(self):
        predictions = [("salom", 0.78), ("yaxshi", 0.99), ("salom", 0.3), ("", None)]
        with tempfile.TemporaryDirectory() as root:
            manifest = Path(root) / "manifest.jsonl"
            (Path(root) / "test.wav").write_bytes(b"fixture")
            manifest.write_text(
                (json.dumps({"audio": "test.wav", "reference": "Salom"}) + "\n") * 4
            )
            out = io.StringIO()
            with (
                patch(
                    "evaluate.post",
                    side_effect=[
                        json.dumps({"text": text, "confidence": p})
                        for text, p in predictions
                    ],
                ),
                contextlib.redirect_stdout(out),
            ):
                evaluate("http://localhost", manifest)
        result = json.loads(out.getvalue())
        self.assertEqual(result["wer"], 0.5)
        self.assertEqual(result["reference_mismatches"], 2)
        self.assertEqual(result["nonempty_drafts"], 3)
        self.assertEqual(result["low_or_missing_confidence_below_0_78"], 1)
        self.assertEqual(result["high_confidence_reference_mismatches"], 1)
        self.assertEqual(result["empty"], 1)
