"""Extract timestamped RGB and Holistic tracks from a rights-cleared original."""

import argparse
import io
import json
import time
from pathlib import Path

import av
import cv2
import mediapipe as mp
import numpy as np
from dataset import digest, document, private_file, require_rights, write_once

PARTS = (("pose", 33), ("face", 468), ("left_hand", 21), ("right_hand", 21))


def crop_pixels(box, width, height):
    if box is None:
        return 0, 0, width, height
    if (
        len(box) != 4
        or not all(np.isfinite(box))
        or not (0 <= box[0] < box[2] <= 1 and 0 <= box[1] < box[3] <= 1)
    ):
        raise ValueError(
            "Expected normalized reviewed signer box [left, top, right, bottom]"
        )
    # Include a margin around the reviewed signing space.
    dx, dy = 0.12 * (box[2] - box[0]), 0.12 * (box[3] - box[1])
    return (
        max(0, int((box[0] - dx) * width)),
        max(0, int((box[1] - dy) * height)),
        min(width, int(np.ceil((box[2] + dx) * width))),
        min(height, int(np.ceil((box[3] + dy) * height))),
    )


def points(result):
    xyz, visible = np.zeros((543, 3), np.float32), np.zeros(543, np.float32)
    offset = 0
    for name, length in PARTS:
        part = getattr(result, name + "_landmarks", None)
        if part:
            for i, point in enumerate(part.landmark):
                xyz[offset + i] = point.x, point.y, point.z
                visible[offset + i] = point.visibility if name == "pose" else 1.0
        offset += length
    return xyz, visible


def propose_region(tracks, masks):
    # Require both hands, face and shoulders in most frames before proposing a tighter crop.
    complete = (
        (masks[:, 11] > 0.6)
        & (masks[:, 12] > 0.6)
        & (masks[:, 33] > 0)
        & (masks[:, 501] > 0)
        & (masks[:, 522] > 0)
    )
    if complete.mean() < 0.8:
        return None
    ids = [0, 11, 12, 13, 14, 15, 16, 23, 24, *range(33, 543)]
    points = tracks[:, ids, :2][masks[:, ids] > 0.5]
    low = np.clip(points.min(0) - 0.05, 0, 1)
    high = np.clip(points.max(0) + 0.05, 0, 1)
    return [float(v) for v in (*low, *high)]


def extract(root, row, fps=8):
    require_rights(row, "preprocessing")
    if not 1 <= fps <= 30:
        raise ValueError("Sampling rate outside 1–30 fps")
    path = private_file(root, row["media"])
    sha = digest(path)
    if sha != row["sha256"]:
        raise ValueError("Original checksum mismatch")
    timestamps, indices, rgb, xyz, masks, blur = [], [], [], [], [], []
    start = time.perf_counter()
    with (
        av.open(str(path)) as container,
        mp.solutions.holistic.Holistic(
            model_complexity=1, smooth_landmarks=True, enable_segmentation=False
        ) as holistic,
    ):
        stream = container.streams.video[0]
        width, height = stream.width, stream.height
        x1, y1, x2, y2 = crop_pixels(row.get("signer_box"), width, height)
        start_ms, end_ms = row.get("sign_ms", (0, float("inf")))
        first_pts, due = None, start_ms
        rate = float(stream.average_rate) if stream.average_rate else None
        meta = {
            "schema": 1,
            "video_id": row["video_id"],
            "source_sha256": sha,
            "original": row["media"],
            "width": width,
            "height": height,
            "nominal_fps": rate,
            "codec": stream.codec_context.name,
            "audio_tracks": len(container.streams.audio),
            "subtitle_tracks": len(container.streams.subtitles),
            "crop_px": [x1, y1, x2, y2],
            "sample_fps": fps,
            "extractor": "mediapipe-holistic-0.10.21",
            "roi_method": "reviewed-box-with-margin"
            if row.get("signer_box")
            else "full-frame",
        }
        for index, frame in enumerate(container.decode(stream)):
            if frame.pts is None:
                raise ValueError("Video lacks presentation timestamps")
            pts = float(frame.pts * frame.time_base) * 1000
            if first_pts is None:
                first_pts = pts
            t = pts - first_pts
            if t >= end_ms:
                break
            if t + 0.001 < due:
                continue
            due = start_ms + (int((t - start_ms + 0.001) * fps / 1000) + 1) * 1000 / fps
            frame_rgb = frame.to_ndarray(format="rgb24")[y1:y2, x1:x2]
            h, w = frame_rgb.shape[:2]
            scale = min(1.0, 640 / max(h, w))
            image = cv2.resize(
                frame_rgb,
                (max(1, round(w * scale)), max(1, round(h * scale))),
                interpolation=cv2.INTER_AREA,
            )
            track, visible = points(holistic.process(image))
            indices.append(index)
            timestamps.append(t)
            rgb.append(cv2.resize(image, (32, 32), interpolation=cv2.INTER_AREA))
            xyz.append(track)
            masks.append(visible)
            blur.append(
                cv2.Laplacian(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY), cv2.CV_64F).var()
            )
    if not timestamps:
        raise ValueError("No timestamped frames in interval")
    masks = np.stack(masks)
    xyz = np.stack(xyz)
    meta["suggested_box_in_crop"] = propose_region(xyz, masks)
    meta.update(
        {
            "frames": len(timestamps),
            "first_pts_ms": first_pts,
            "last_sample_ms": timestamps[-1],
            "elapsed_seconds": round(time.perf_counter() - start, 3),
            "mean_laplacian_variance": float(np.mean(blur)),
            "face_present": float(np.mean(masks[:, 33] > 0)),
            "left_present": float(np.mean(masks[:, 501] > 0)),
            "right_present": float(np.mean(masks[:, 522] > 0)),
        }
    )
    return meta, {
        "frame_index": np.asarray(indices),
        "t_ms": np.asarray(timestamps),
        "rgb": np.stack(rgb),
        "xyz": xyz,
        "visibility": masks,
    }


def save(root, row, output, fps=8):
    meta, arrays = extract(root, row, fps)
    buffer = io.BytesIO()
    np.savez_compressed(
        buffer, **arrays, metadata=np.frombuffer(document(meta), dtype=np.uint8)
    )
    write_once(output, buffer.getvalue())
    return meta


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("row", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--fps", type=int, default=8)
    args = parser.parse_args()
    print(
        document(
            save(args.root, json.loads(args.row.read_text()), args.output, args.fps)
        ).decode()
    )
