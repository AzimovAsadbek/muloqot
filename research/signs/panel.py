"""Run and measure the private cross-language sentence experiment."""

import argparse
import csv
import json
import platform
import statistics
import time
from collections import Counter
from pathlib import Path

import numpy as np
from dataset import private_file, require_rights
from temporal import FrameBuffer, WindowStream, rank, representations

MODEL = "azsld-temporal-retrieval-v1"


def language_material(root):
    with private_file(root, "originals/sentence_list.csv").open(
        encoding="utf-8-sig", newline=""
    ) as f:
        return {
            row["Folder name"]: row["Natural language sentence"]
            for row in csv.DictReader(f)
        }


def read_panel(root):
    rows = json.loads((root / "diagnostic-panel.json").read_text())
    for row in rows:
        require_rights(row, "foreign-benchmark")
    return rows


def arrays(root, row):
    with np.load(
        private_file(root, "features/" + row["video_id"] + ".npz"), allow_pickle=False
    ) as f:
        meta = json.loads(f["metadata"].tobytes())
        if meta["source_sha256"] != row["sha256"]:
            raise ValueError("Feature lineage mismatch")
        return meta, representations(f)


def recording_day(row):
    return Path(row["media"]).name.split(" ")[0]


def held_out(row, other):
    return (
        recording_day(row) != recording_day(other) and row["sha256"] != other["sha256"]
    )


def run(root):
    rows = read_panel(root)
    loaded = [arrays(root, row) for row in rows]
    counts, latencies, correct = Counter(), [], {}
    for i, row in enumerate(rows):
        refs = [j for j, r in enumerate(rows) if held_out(row, r)]
        for rep in ("rgb", "landmarks", "fusion"):
            for method in ("mean", "dtw"):
                start = time.perf_counter_ns()
                ranking = rank(
                    loaded[i][1][rep],
                    [(rows[j]["class_id"], loaded[j][1][rep]) for j in refs],
                    method,
                )
                ms = (time.perf_counter_ns() - start) / 1e6
                name = f"{rep}_{method}"
                correct[name] = correct.get(name, 0) + int(
                    ranking[0][0] == row["class_id"]
                )
                if name == "fusion_dtw":
                    latencies.append(ms)
        counts[row["class_id"]] += 1
    metas = [m for m, _ in loaded]
    elapsed = sum(m["elapsed_seconds"] for m in metas)
    frames = sum(m["frames"] for m in metas)
    originals = [private_file(root, r["media"]) for r in rows]
    annotations = [
        json.loads(private_file(root, r["annotation"]).read_text()) for r in rows
    ]
    return {
        "model": MODEL,
        "language": "Azerbaijani Sign Language (sgn-AZ-x-azsld)",
        "system": platform.machine(),
        "clips_by_prompt": dict(counts),
        "recording_days": len({recording_day(r) for r in rows}),
        "original_bytes": sum(p.stat().st_size for p in originals),
        "unique_source_hashes": len({r["sha256"] for r in rows}),
        "measured_video_formats": sorted(
            {
                str(
                    (
                        m["width"],
                        m["height"],
                        round(m["nominal_fps"], 3),
                        m["codec"],
                        m["audio_tracks"],
                        m["subtitle_tracks"],
                    )
                )
                for m in metas
            }
        ),
        "timed_glosses": sum(
            sum("frameRange" in t for t in ann["tags"]) for ann in annotations
        ),
        "source_frames": sum(ann["framesCount"] for ann in annotations),
        "sampled_frames": frames,
        "preprocessing_seconds": round(elapsed, 2),
        "sampled_frames_per_second": round(frames / elapsed, 2),
        "part_presence": {
            k: round(sum(m[k] * m["frames"] for m in metas) / frames, 3)
            for k in ("face_present", "left_present", "right_present")
        },
        "correct_of_12": correct,
        "fusion_dtw_median_ms": round(statistics.median(latencies), 2),
        "fusion_dtw_p95_ms": round(float(np.percentile(latencies, 95)), 2),
        "split": "leave each recording day out; signer identity not established; closed set, no abstention threshold calibrated",
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    sub = p.add_subparsers(dest="action", required=True)
    sub.add_parser("extract")
    sub.add_parser("benchmark")
    watch = sub.add_parser("recognize")
    watch.add_argument("video_id")
    render = sub.add_parser("render")
    render.add_argument("source_sentence", help="Complete original Azerbaijani prompt")
    args = p.parse_args()
    root = args.root
    rows = read_panel(root)
    if args.action == "extract":
        from preprocess import save

        for row in rows:
            target = root / "features" / (row["video_id"] + ".npz")
            if target.exists():
                arrays(root, row)
                continue
            meta = save(root, row, target)
            print(row["video_id"], meta["frames"], flush=True)
    elif args.action == "benchmark":
        print(json.dumps(run(root), indent=2, ensure_ascii=False))
    elif args.action == "render":
        sentences = language_material(root)
        match = next(
            (r for r in rows if sentences[r["class_id"]] == args.source_sentence), None
        )
        print(
            private_file(root, match["media"]) if match else "No source sentence match"
        )
    else:
        row = next((r for r in rows if r["video_id"] == args.video_id), None)
        if row is None:
            p.error("Unknown panel recording")
        sentences = language_material(root)
        with np.load(
            private_file(root, "features/" + row["video_id"] + ".npz"),
            allow_pickle=False,
        ) as f:
            sequence = representations(f)["fusion"]
            refs = [
                (r["class_id"], arrays(root, r)[1]["fusion"])
                for r in rows
                if held_out(row, r)
            ]
            stream = WindowStream(
                row["video_id"], "sgn-AZ-x-azsld", MODEL, lambda x: rank(x, refs)[:1]
            )
            buffer = FrameBuffer(fps=8)
            for i, (t, x) in enumerate(zip(f["t_ms"], sequence)):
                if buffer.offer(i, float(t), x):
                    timestamp, features = buffer.take()
                    ev = stream.put(stream.count, timestamp, features)
                    if ev:
                        print(json.dumps(ev))
            event = stream.finish()
            result = rank(sequence, refs)[0]
            print(
                json.dumps(
                    {
                        **event,
                        "state": "candidate",
                        "candidates": [result],
                        "source_prompt": sentences[result[0]],
                        "boundary": "end of authored clip",
                        "language_of_prompt": "az",
                    },
                    ensure_ascii=False,
                )
            )


if __name__ == "__main__":
    main()
