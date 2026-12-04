import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from dataset import build, digest, document
from target_benchmark import benchmark, evaluate
from temporal import dtw


class TargetBenchmarkTests(unittest.TestCase):
    def test_frozen_splits_rights_and_bound_features(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "features").mkdir()
            rows = []
            for i, (split, text, intensity) in enumerate(
                [
                    ("train", "alpha", 12),
                    ("train", "beta", 80),
                    ("validation", "alpha", 12),
                    ("validation", "outside-calibration", 200),
                    ("test", "beta", 80),
                    ("test", "novel", 220),
                ]
            ):
                ident = f"fixture-{i}"
                source = root / ident
                source.write_bytes(ident.encode())
                row = {
                    "video_id": ident,
                    "media": ident,
                    "sha256": digest(source),
                    "split": split,
                    "signer_id": split,
                    "source_group": ident,
                    "duplicate_group": ident,
                    "language_id": "sgn-UZ-x-pilot",
                    "duration_ms": 500,
                    "sign_ms": [0, 500],
                    "original_text": text,
                    "translated_text": text,
                    "gloss_sequence": [],
                    "non_manual_markers": [],
                    "facial_expression_annotations": [],
                    "hand_dominance": "unknown",
                    "annotation_status": "reviewed",
                    "annotator_id": "fixture-a",
                    "reviewer_id": "fixture-b",
                    "consent_ref": "technical-fixture",
                    "license_ref": "technical-fixture",
                    "consent_status": "granted",
                    "license_status": "verified",
                    "withdrawn": False,
                    "permitted_uses": ["preprocessing", "research-training"],
                }
                rows.append(row)
                np.savez(
                    root / "features" / (ident + ".npz"),
                    metadata=np.frombuffer(
                        document({"video_id": ident, "source_sha256": row["sha256"]}),
                        dtype=np.uint8,
                    ),
                    rgb=np.full((3, 32, 32, 3), intensity, dtype=np.uint8),
                    xyz=np.zeros((3, 543, 3)),
                    visibility=np.zeros((3, 543)),
                    t_ms=np.array([0, 125, 250]),
                )
            release = build(root, rows)

            def run():
                return benchmark(root, release, rows, "sgn-UZ-x-pilot")

            report = run()
            self.assertEqual(report["results"]["rgb"]["correct"], 1)
            self.assertEqual(report["results"]["rgb"]["abstained"], 1)
            self.assertEqual(report["results"]["landmarks"]["abstained"], 2)
            self.assertEqual(report["splits"]["test"], {"sentences": 2, "signers": 1})
            self.assertNotIn("technical-fixture", json.dumps(report))
            self.assertNotIn("alpha", json.dumps(report))
            with self.assertRaisesRegex(ValueError, "on hold"):
                benchmark(
                    root,
                    release,
                    [dict(row, withdrawn=True) for row in rows],
                    "sgn-UZ-x-pilot",
                )
            feature = root / "features" / "fixture-4.npz"
            feature.write_bytes((root / "features" / "fixture-3.npz").read_bytes())
            with self.assertRaisesRegex(ValueError, "Mismatched feature"):
                run()

    def test_unknowns_and_rolling_dtw(self):
        a = np.array([[0.0], [1.0]])
        b = np.array([[1.0], [2.0]])
        self.assertEqual(dtw(a, b), 0.5)
        with self.assertRaisesRegex(ValueError, "out-of-catalog"):
            evaluate([("a", a), ("b", b)], [("a", a)], [("b", b)])
