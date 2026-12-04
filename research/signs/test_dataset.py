import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path

from dataset import build, digest, private_file, require_rights, write_once
from lineage import audit


class CorpusTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "source").write_bytes(b"generated fixture, no person")
        self.row = {
            "video_id": "one",
            "media": "source",
            "sha256": digest(self.root / "source"),
            "split": "train",
            "signer_id": "fixture",
            "source_group": "session",
            "duplicate_group": "related",
            "language_id": "sgn-UZ-x-pilot",
            "duration_ms": 100,
            "consent_status": "granted",
            "license_status": "verified",
            "consent_ref": "fixture",
            "license_ref": "fixture",
            "permitted_uses": ["research-training", "preprocessing"],
            "withdrawn": False,
            "annotation_status": "reviewed",
            "annotator_id": "test-a",
            "reviewer_id": "test-b",
            "original_text": "fixture",
            "translated_text": "fixture",
            "sign_ms": [10, 80],
            "speech_ms": [0, 60],
            "hand_dominance": "unknown",
            "non_manual_markers": [],
            "facial_expression_annotations": [],
            "gloss_sequence": [],
        }

    def test_version_order_and_lineage(self):
        a = self.row
        b = dict(a, video_id="two", sign_ms=[80, 100])
        self.assertEqual(build(self.root, [a, b]), build(self.root, [b, a]))
        self.assertNotEqual(
            build(self.root, [a])["dataset_version"],
            build(self.root, [b])["dataset_version"],
        )
        for diff in [
            {"sha256": "bad"},
            {"language_id": "sgn-AZ-x-azsld"},
            {"sign_ms": [1, 120]},
            {"signer_id": "unknown"},
            {"reviewer_id": "test-a"},
            {"speech_ms": [-2, 5]},
            {"withdrawn": True},
            {"permitted_uses": ["preprocessing"]},
        ]:
            with self.subTest(diff=diff), self.assertRaises(ValueError):
                build(self.root, [dict(a, **diff)])

    def test_split_leakage(self):
        (self.root / "other").write_bytes(b"another fixture")
        other = dict(
            self.row,
            video_id="two",
            split="test",
            media="other",
            sha256=digest(self.root / "other"),
            signer_id="b",
            source_group="b",
            duplicate_group="b",
        )
        for key in ["signer_id", "source_group", "duplicate_group", "hash"]:
            changed = dict(other)
            if key == "hash":
                changed.update(media=self.row["media"], sha256=self.row["sha256"])
            else:
                changed[key] = self.row[key]
            with self.subTest(key=key), self.assertRaises(ValueError):
                build(self.root, [self.row, changed])

    def test_current_rights_hold_only_affected_descendants(self):
        now = datetime(2026, 12, 5, tzinfo=UTC)
        (self.root / "second").write_bytes(b"other generated source")
        second = dict(
            self.row,
            media="second",
            sha256=digest(self.root / "second"),
            video_id="two",
        )
        release = build(self.root, [self.row, second])

        def artifact(name, inputs):
            path = self.root / name
            path.write_text(name)
            return {"path": name, "sha256": digest(path), "inputs": inputs}

        feature = artifact("features", [self.row["sha256"]])
        model = artifact("model", [feature["sha256"]])
        player = artifact("player", [model["sha256"], release["dataset_version"]])
        separate = artifact("separate", [second["sha256"]])
        artifacts = [player, separate, model, feature]
        clean = audit(self.root, release, [self.row, second], artifacts, now)
        self.assertTrue(clean["release_eligible"])
        for change in (
            {"withdrawn": True},
            {"rights_until": now.isoformat()},
            {"rights_until": "unknown"},
            {"permitted_uses": ["preprocessing"]},
            {"consent_ref": "other"},
        ):
            report = audit(
                self.root, release, [dict(self.row, **change), second], artifacts, now
            )
            self.assertFalse(report["release_eligible"])
            self.assertEqual(report["held_sources"], [self.row["sha256"]])
            self.assertEqual(
                set(report["held_derivatives"]),
                {a["sha256"] for a in (feature, model, player)},
            )
        self.assertFalse(
            audit(self.root, release, [second], artifacts, now)["release_eligible"]
        )
        for invalid in (
            [dict(feature, inputs=["missing"])],
            [dict(model, inputs=[model["sha256"]])],
            [dict(feature, sha256="wrong")],
        ):
            with self.assertRaises(ValueError):
                audit(self.root, release, [self.row, second], invalid, now)

    def test_private_files_and_uses(self):
        with self.assertRaises(ValueError):
            private_file(self.root, "/etc/hosts")
        (self.root / "link").symlink_to("/etc/hosts")
        with self.assertRaises(ValueError):
            private_file(self.root, "link")
        with self.assertRaises(ValueError):
            require_rights(
                dict(self.row, permitted_uses="preprocessing"), "preprocessing"
            )
        with self.assertRaises(FileExistsError):
            write_once(self.root / "source", b"replacement")
        self.assertEqual(
            (self.root / "source").read_bytes(), b"generated fixture, no person"
        )
