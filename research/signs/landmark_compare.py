"""Compare CPU hand presence for standalone Hands and Holistic on the same frames."""

import argparse
import json
import time
from pathlib import Path

import av
import cv2
import mediapipe as mp
import numpy as np
from dataset import digest, private_file, require_rights
from panel import read_panel


def compare(root):
    row = read_panel(root)[0]
    require_rights(row, "preprocessing")
    path = private_file(root, row["media"])
    if digest(path) != row["sha256"]:
        raise ValueError("Source digest changed")
    with np.load(
        private_file(root, "features/" + row["video_id"] + ".npz"), allow_pickle=False
    ) as f:
        indices = set(f["frame_index"].tolist())
        masks = f["visibility"]
        holistic = int(np.sum((masks[:, 501] > 0) & (masks[:, 522] > 0)))
    two = 0
    started = time.perf_counter()
    with (
        av.open(str(path)) as container,
        mp.solutions.hands.Hands(max_num_hands=2) as hands,
    ):
        for i, frame in enumerate(container.decode(video=0)):
            if i in indices:
                rgb = frame.to_ndarray(format="rgb24")
                ratio = min(1, 640 / max(rgb.shape[:2]))
                rgb = cv2.resize(
                    rgb, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA
                )
                result = hands.process(rgb)
                two += int(len(result.multi_hand_landmarks or []) == 2)
    return {
        "recording": row["video_id"],
        "frames": len(indices),
        "both_hands_holistic": holistic,
        "two_hands_standalone": two,
        "standalone_elapsed_s": round(time.perf_counter() - started, 2),
        "scope": "detection presence; no manual ground truth",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    print(json.dumps(compare(parser.parse_args().root), indent=2))
