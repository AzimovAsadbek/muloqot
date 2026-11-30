"""Map inclusive source frame labels to half-open intervals on the video PTS clock."""

import argparse
import itertools
import json
import statistics
from pathlib import Path

import av
from dataset import bounds, digest, private_file, require_rights
from panel import read_panel


def intervals(starts, end_ms, tags, speech_ms=None):
    if (
        not starts
        or starts[0] != 0
        or any(a >= b for a, b in itertools.pairwise(starts))
        or end_ms <= starts[-1]
    ):
        raise ValueError("Invalid presentation clock")
    edges = [*starts, end_ms]
    result = []
    for tag in tags:
        if "frameRange" not in tag:
            continue
        first, last = tag["frameRange"]
        if (
            type(first) != int
            or type(last) != int
            or not 0 <= first <= last < len(starts)
        ):
            raise ValueError("Annotation outside source timeline")
        result.append(
            {"gloss": tag["name"], "sign_ms": [edges[first], edges[last + 1]]}
        )
    if not result:
        raise ValueError("No timed glosses")
    sign = [min(r["sign_ms"][0] for r in result), max(r["sign_ms"][1] for r in result)]
    if speech_ms is not None and (not bounds(speech_ms) or speech_ms[1] > end_ms):
        raise ValueError("Invalid source speech interval")
    return {
        "glosses": result,
        "sign_ms": sign,
        "speech_ms": speech_ms,
        "onset_lag_ms": sign[0] - speech_ms[0] if speech_ms else None,
    }


def aligned(root, row):
    require_rights(row, "preprocessing")
    path = private_file(root, row["media"])
    if digest(path) != row["sha256"]:
        raise ValueError("Original checksum changed")
    pts = []
    with av.open(str(path)) as container:
        for frame in container.decode(video=0):
            if frame.pts is None:
                raise ValueError("Missing video PTS")
            pts.append(float(frame.pts * frame.time_base) * 1000)
            duration = float((frame.duration or 0) * frame.time_base) * 1000
    if len(pts) < 2:
        raise ValueError("Insufficient video timing")
    start = pts[0]
    times = [v - start for v in pts]
    last = (
        duration
        if duration > 0
        else statistics.median(b - a for a, b in itertools.pairwise(times))
    )
    ann = json.loads(private_file(root, row["annotation"]).read_text())
    return {
        "video_id": row["video_id"],
        **intervals(times, times[-1] + last, ann["tags"], row.get("speech_ms")),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    args = p.parse_args()
    print(
        json.dumps(
            [aligned(args.root, row) for row in read_panel(args.root)],
            ensure_ascii=False,
            indent=2,
        )
    )
