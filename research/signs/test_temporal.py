import tempfile
import unittest
from pathlib import Path

import av
import numpy as np
from dataset import digest
from preprocess import crop_pixels, save
from temporal import FrameBuffer, WindowStream, dtw, rank, representations


class TemporalTests(unittest.TestCase):
    def test_continuity_and_cancellation(self):
        x = np.arange(8, dtype=float).reshape(-1, 1)
        self.assertEqual(dtw(x, x), 0)
        self.assertGreater(dtw(x, x[::-1]), 0)
        self.assertEqual(rank(x, [("wrong", x[::-1]), ("right", x)])[0][0], "right")
        stream = WindowStream(
            "s", "x-fixture", "test", lambda y: y[:, 0].tolist(), 4, 2
        )
        events = [stream.put(i, i * 110, v) for i, v in enumerate(x)]
        self.assertEqual(events[5]["candidates"], [2, 3, 4, 5])
        self.assertEqual(events[5]["audience"], "private-review")
        with self.assertRaises(ValueError):
            stream.put(11, 900, x[0])
        stream.cancel()
        with self.assertRaises(ValueError):
            stream.put(8, 910, x[0])

    def test_pressure_reconnect_and_gaps(self):
        queue = FrameBuffer(fps=10, capacity=2)
        self.assertTrue(queue.offer(0, 0, 1))
        self.assertTrue(queue.offer(1, 100, 2))
        self.assertFalse(queue.offer(2, 200, 3))
        with self.assertRaises(BufferError):
            queue.offer(3, 300, 4)
        self.assertIsNone(queue.take())
        with self.assertRaises(ValueError):
            queue.offer(4, 400, 5)
        fresh = FrameBuffer()
        with self.assertRaises(ValueError):
            fresh.offer(1, 0, 1)

    def test_alignment_uses_variable_pts_and_separate_speech(self):
        from align import intervals

        tags = [
            {"name": "A", "frameRange": [1, 2]},
            {"name": "B", "frameRange": [3, 3]},
        ]
        result = intervals([0, 20, 80, 119], 161, tags, [5, 110])
        self.assertEqual(result["glosses"][0]["sign_ms"], [20, 119])
        self.assertEqual(result["sign_ms"], [20, 161])
        self.assertEqual(result["onset_lag_ms"], 15)
        self.assertIsNone(intervals([0, 20, 80, 119], 161, tags)["onset_lag_ms"])
        with self.assertRaises(ValueError):
            intervals([0, 20], 40, tags)

    def test_duplicate_candidates_are_suggestions(self):
        from duplicates import candidates

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            rgb = np.random.default_rng(17).integers(
                0, 255, size=(8, 32, 32, 3), dtype=np.uint8
            )
            np.savez(root / "a.npz", rgb=rgb)
            np.savez(root / "b.npz", rgb=rgb.copy())
            np.savez(root / "c.npz", rgb=255 - rgb)
            self.assertEqual(
                candidates(sorted(root.glob("*.npz")), 0),
                [{"first": "a", "second": "b", "distance": 0}],
            )

    def test_decode_black_fixture_and_missing_tracks(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            with av.open(str(root / "fixture.mp4"), "w") as out:
                stream = out.add_stream("mpeg4", rate=12)
                stream.width, stream.height, stream.pix_fmt = 96, 64, "yuv420p"
                for _ in range(9):
                    for packet in stream.encode(
                        av.VideoFrame.from_ndarray(
                            np.zeros((64, 96, 3), dtype=np.uint8), format="rgb24"
                        )
                    ):
                        out.mux(packet)
                for packet in stream.encode():
                    out.mux(packet)
            row = {
                "video_id": "fixture",
                "media": "fixture.mp4",
                "sha256": digest(root / "fixture.mp4"),
                "consent_status": "granted",
                "license_status": "verified",
                "license_ref": "fixture",
                "consent_ref": "fixture",
                "withdrawn": False,
                "permitted_uses": ["preprocessing"],
                "sign_ms": [0, 650],
            }
            output = root / "features.npz"
            meta = save(root, row, output, 6)
            self.assertEqual(meta["frames"], 4)
            self.assertIsNone(meta["suggested_box_in_crop"])
            with np.load(output, allow_pickle=False) as f:
                self.assertEqual(f["xyz"].shape, (4, 543, 3))
                self.assertEqual(f["visibility"].sum(), 0)
                self.assertTrue(np.all(np.diff(f["t_ms"]) > 0))
                self.assertTrue(np.all(np.isfinite(representations(f)["fusion"])))
            with self.assertRaises(ValueError):
                crop_pixels([0.5, 0, 0, 1], 96, 64)
