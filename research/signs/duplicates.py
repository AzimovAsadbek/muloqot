"""Suggest perceptually similar recordings for human split review."""

import argparse
import itertools
import json
from pathlib import Path

import numpy as np


def fingerprint(rgb):
    if len(rgb) == 0:
        raise ValueError("Empty RGB timeline")
    frames = rgb[np.linspace(0, len(rgb) - 1, 8).round().astype(int)].astype(np.float32)
    gray = frames.mean(axis=-1).reshape(8, 8, 4, 8, 4).mean(axis=(2, 4))
    return gray[:, :, 1:] > gray[:, :, :-1]


def candidates(files, max_distance):
    if not 0 <= max_distance <= 1:
        raise ValueError("Invalid Hamming threshold")
    hashes = {}
    for path in files:
        with np.load(path, allow_pickle=False) as feature:
            hashes[path.stem] = fingerprint(feature["rgb"])
    groups = []
    for first, second in itertools.combinations(hashes, 2):
        distance = float(np.mean(hashes[first] != hashes[second]))
        if distance <= max_distance:
            groups.append(
                {"first": first, "second": second, "distance": round(distance, 4)}
            )
    return groups


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("features", type=Path)
    p.add_argument("--distance", type=float, default=0.06)
    args = p.parse_args()
    print(
        json.dumps(
            candidates(sorted(args.features.glob("*.npz")), args.distance), indent=2
        )
    )
