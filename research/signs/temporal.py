"""Small CPU baselines for sequences of frames. No production language model."""

from collections import deque

import numpy as np


def representations(arrays):
    rgb = arrays["rgb"].astype(np.float32) / 255
    # Pool only the appearance baseline. Full-resolution RGB stays in the original file.
    pooled = (
        rgb.reshape(len(rgb), 4, 8, 4, 8, 3).mean(axis=(2, 4)).reshape(len(rgb), -1)
    )
    xyz, mask = arrays["xyz"], arrays["visibility"]
    # Shoulders define the origin/scale in normalized crop space. Preserve hand and face geometry.
    ids = [
        0,
        11,
        12,
        13,
        14,
        15,
        16,
        23,
        24,
        33 + 13,
        33 + 14,
        33 + 33,
        33 + 133,
        33 + 152,
        33 + 263,
        33 + 362,
        *range(501, 543),
    ]
    shoulders = (xyz[:, 11:12, :2] + xyz[:, 12:13, :2]) / 2
    width = np.linalg.norm(xyz[:, 11, :2] - xyz[:, 12, :2], axis=1)
    valid = (
        (mask[:, ids] > 0.4)
        & (mask[:, 11:12] > 0.4)
        & (mask[:, 12:13] > 0.4)
        & (width[:, None] > 0.03)
    )
    coordinates = (xyz[:, ids, :2] - shoulders) / np.maximum(width[:, None, None], 0.03)
    coordinates = np.clip(coordinates, -4, 4) * valid[:, :, None]
    pose = np.concatenate([coordinates.reshape(len(xyz), -1), valid], axis=1).astype(
        np.float32
    )
    return {
        "rgb": pooled,
        "landmarks": pose,
        "fusion": np.concatenate([pooled, pose], axis=1),
    }


def dtw(a, b):
    """Mean local squared distance along an order-preserving alignment."""
    if not len(a) or not len(b):
        raise ValueError("Empty sequence")
    cost = np.mean((a[:, None] - b[None, :]) ** 2, axis=-1)
    prev = np.full(len(b) + 1, np.inf)
    prev[0] = 0
    for row in cost:
        curr = np.full_like(prev, np.inf)
        for j, value in enumerate(row, 1):
            curr[j] = value + min(prev[j], curr[j - 1], prev[j - 1])
        prev = curr
    return float(prev[-1] / (len(a) + len(b)))


def rank(sequence, refs, method="dtw"):
    scores = {}
    for label, reference in refs:
        score = (
            dtw(sequence, reference)
            if method == "dtw"
            else float(np.mean((sequence.mean(0) - reference.mean(0)) ** 2))
        )
        scores[label] = min(scores.get(label, float("inf")), score)
    return sorted(scores.items(), key=lambda item: (item[1], item[0]))


class WindowStream:
    """One stream per participant. A discontinuity requires a fresh session."""

    def __init__(self, session_id, language_id, model_version, score, window=16, hop=8):
        if (
            not session_id
            or not model_version
            or not language_id
            or not 0 < hop <= window
        ):
            raise ValueError("Invalid stream configuration")
        self.session_id, self.language_id, self.model_version = (
            session_id,
            language_id,
            model_version,
        )
        self.score, self.window, self.hop = score, window, hop
        self.frames = deque(maxlen=window)
        self.count, self.last, self.closed = 0, -1, False

    def put(self, seq, ms, features):
        if self.closed or seq != self.count or not np.isfinite(ms) or ms <= self.last:
            raise ValueError("Out of order or closed stream")
        self.frames.append(features)
        self.last = ms
        self.count += 1
        if (
            len(self.frames) == self.window
            and (self.count - self.window) % self.hop == 0
        ):
            return self.event("partial", self.score(np.stack(self.frames)))
        return None

    def event(self, state, candidates):
        return {
            "session_id": self.session_id,
            "sequence_id": self.count,
            "t_ms": self.last,
            "language_id": self.language_id,
            "model_version": self.model_version,
            "state": state,
            "candidates": candidates,
            "confidence": None,
            "audience": "private-review",
        }

    def finish(self):
        if self.closed or not self.frames:
            raise ValueError("No active frames")
        self.closed = True
        result = self.event("end-of-input", self.score(np.stack(self.frames)))
        self.frames.clear()
        return result

    def cancel(self):
        self.closed = True
        self.frames.clear()


class FrameBuffer:
    """Pace by source PTS, reduce sampling under pressure, invalidate an overloaded turn."""

    def __init__(self, fps=8, capacity=8):
        if not 1 <= fps <= 30 or capacity < 2:
            raise ValueError("Invalid frame budget")
        self.fps, self.capacity = fps, capacity
        self.pending = deque()
        self.next_ms, self.last_ms = 0, -1
        self.next_sequence = 0
        self.closed = False

    def offer(self, sequence, t_ms, frame):
        if (
            self.closed
            or sequence != self.next_sequence
            or not np.isfinite(t_ms)
            or t_ms <= self.last_ms
        ):
            self.cancel()
            raise ValueError("Source discontinuity")
        self.next_sequence += 1
        self.last_ms = t_ms
        if t_ms < self.next_ms:
            return False
        if len(self.pending) >= self.capacity:
            self.cancel()
            raise BufferError("Frame budget exhausted; start a new turn")
        loaded = len(self.pending) >= self.capacity // 2
        step = (2000 if loaded else 1000) / self.fps
        self.next_ms += (int((t_ms - self.next_ms) / step) + 1) * step
        self.pending.append((t_ms, frame))
        return True

    def take(self):
        return self.pending.popleft() if self.pending else None

    def cancel(self):
        self.pending.clear()
        self.closed = True
