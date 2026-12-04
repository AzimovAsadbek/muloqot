"""Evaluate retrieval of reviewed whole sentences on a private, signer-disjoint target release."""

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np
from dataset import build, digest, document, private_file, write_once
from lineage import audit
from temporal import rank, representations


def candidate(sample, references):
    scores = rank(sample, references)
    label, distance = scores[0]
    if not np.isfinite(distance) or scores[1][1] == distance:
        return None, distance
    return label, distance


def evaluate(train, validation, test):
    labels = {label for label, _ in train}
    if len(labels) < 2:
        raise ValueError("Training needs at least two reviewed sentences")
    for split in (validation, test):
        seen = {label in labels for label, _ in split}
        if seen != {False, True}:
            raise ValueError(
                "Validation and test each need known and out-of-catalog sentences"
            )
    correct, unsafe = [], []
    for expected, frames in validation:
        prediction, distance = candidate(frames, train)
        if prediction is not None:
            (correct if prediction == expected else unsafe).append(distance)
    ceiling = min(unsafe, default=float("inf"))
    limit = max((value for value in correct if value < ceiling), default=None)
    counts = Counter(total=len(test))
    for expected, frames in test:
        prediction, distance = candidate(frames, train)
        counts["unknown"] += expected not in labels
        if limit is None or prediction is None or distance > limit:
            counts["abstained"] += 1
        elif prediction == expected:
            counts["correct"] += 1
        else:
            counts["false_accepts"] += 1
            counts["unknown_false_accepts"] += expected not in labels
    return {
        "validation_distance_limit": limit,
        **{
            key: counts[key]
            for key in (
                "total",
                "unknown",
                "correct",
                "false_accepts",
                "unknown_false_accepts",
                "abstained",
            )
        },
    }


def benchmark(root, release, current, language):
    if not audit(root, release, current, [])["release_eligible"]:
        raise ValueError("A source is on hold")
    rows = release["sentences"]
    if build(root, rows, language) != release:
        raise ValueError("Inputs or release differ from the frozen manifest")
    splits = {split: [] for split in ("train", "validation", "test")}
    feature_parents = {}
    for row in rows:
        path = private_file(root, "features/" + row["video_id"] + ".npz")
        with np.load(path, allow_pickle=False) as feature:
            meta = json.loads(feature["metadata"].tobytes())
            times = feature["t_ms"]
            if (
                meta["video_id"] != row["video_id"]
                or meta["source_sha256"] != row["sha256"]
                or times.ndim != 1
                or not len(times)
                or not np.isfinite(times).all()
                or np.any(np.diff(times) <= 0)
                or times[0] < row["sign_ms"][0]
                or times[-1] >= row["sign_ms"][1]
            ):
                raise ValueError("Mismatched feature or segment")
            reps = representations(feature)
            if any(
                len(frames) != len(times) or not np.isfinite(frames).all()
                for frames in reps.values()
            ):
                raise ValueError("Invalid feature frames")
        splits[row["split"]].append((row["translated_text"], reps))
        feature_parents[digest(path)] = row["sha256"]
    results = {}
    for rep in ("rgb", "landmarks", "fusion"):
        results[rep] = evaluate(
            *[
                [(text, features[rep]) for text, features in group]
                for group in splits.values()
            ]
        )
    return {
        "task": "reviewed-sentence-retrieval",
        "language": language,
        "dataset_version": release["dataset_version"],
        "feature_parents": feature_parents,
        "splits": {
            name: {
                "sentences": len(group),
                "signers": len({r["signer_id"] for r in rows if r["split"] == name}),
            }
            for name, group in splits.items()
        },
        "results": results,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("root", "release", "current_rights", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--language", default="sgn-UZ-x-pilot")
    args = parser.parse_args()
    frozen = json.loads(args.release.read_text())
    report = benchmark(
        args.root, frozen, json.loads(args.current_rights.read_text()), args.language
    )
    if not audit(args.root, frozen, json.loads(args.current_rights.read_text()), [])[
        "release_eligible"
    ]:
        raise ValueError("Rights changed during evaluation")
    write_once(args.output, document(report))
