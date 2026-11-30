"""Run a saved private AzSLD model on one cleared panel recording."""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from dataset import digest, private_file
from gloss_benchmark import CTCStream
from neural import CausalCTC
from panel import arrays, read_panel


def decode(root, checkpoint, video_id):
    rows = read_panel(root)
    row = next((r for r in rows if r["video_id"] == video_id), None)
    if row is None:
        raise ValueError("Unknown cleared recording")
    torch.set_num_threads(1)
    with np.load(checkpoint, allow_pickle=False) as saved:
        card = json.loads(saved["metadata"].tobytes())
        if (
            card["scope"] != "foreign-benchmark"
            or card["language"] != row["language_id"]
        ):
            raise ValueError("Model purpose or language mismatch")
        model = CausalCTC(card["inputs"], 32, len(card["vocab"]) + 1)
        model.load_state_dict(
            {name: torch.from_numpy(saved[name]) for name in model.state_dict()}
        )
    _, reps = arrays(root, row)
    x = torch.from_numpy(reps["fusion"])
    with np.load(
        private_file(root, "features/" + video_id + ".npz"), allow_pickle=False
    ) as f:
        timestamps = f["t_ms"]
    stream = CTCStream(model)
    decoded = []
    version = digest(checkpoint)
    for start in range(0, len(x), 4):
        chunk = x[start : start + 4]
        decoded.extend(card["vocab"][t - 1] for t in stream.push(start, chunk))
        yield {
            "session_id": video_id,
            "sequence_id": stream.sequence,
            "t_ms": float(timestamps[stream.sequence - 1]),
            "language_id": row["language_id"],
            "state": "private-partial",
            "glosses": list(decoded),
            "model_version": version,
            "confidence": None,
        }
    stream.finish()
    yield {
        "session_id": video_id,
        "sequence_id": len(x),
        "t_ms": float(timestamps[-1]),
        "language_id": row["language_id"],
        "state": "end-of-authored-clip",
        "glosses": list(decoded),
        "model_version": version,
        "confidence": None,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("checkpoint", type=Path)
    p.add_argument("video_id")
    args = p.parse_args()
    for event in decode(args.root, args.checkpoint, args.video_id):
        print(json.dumps(event, ensure_ascii=False))
