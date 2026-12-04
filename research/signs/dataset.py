"""Validate a private, versioned sentence corpus before using target data."""

import argparse
import hashlib
import json
import math
import os
from datetime import UTC, datetime
from pathlib import Path
from tempfile import NamedTemporaryFile


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def private_file(root, name):
    if not name or Path(name).is_absolute():
        raise ValueError("Expected a relative private media path")
    path = (root / name).resolve(strict=True)
    path.relative_to(root.resolve())
    if not path.is_file():
        raise ValueError("Expected a regular media file")
    return path


def write_once(path, data):
    """Publish a complete new artifact without overwriting another run."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(data)
            temp.flush()
            os.link(temp.name, path)
        finally:
            os.unlink(temp.name)


def document(obj):
    return (
        json.dumps(
            obj, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2
        ).encode()
        + b"\n"
    )


def bounds(pair):
    return (
        isinstance(pair, list)
        and len(pair) == 2
        and all(type(i) in (int, float) and math.isfinite(i) for i in pair)
        and 0 <= pair[0] < pair[1]
    )


def require_rights(row, purpose, now=None):
    if "rights_until" in row:
        try:
            until = datetime.fromisoformat(row["rights_until"])
        except (TypeError, ValueError) as exc:
            raise ValueError("Invalid rights expiry") from exc
        if until.tzinfo is None or until <= (now or datetime.now(UTC)):
            raise ValueError("Missing current rights: expired or ambiguous expiry")
    if (
        row.get("consent_status") != "granted"
        or row.get("license_status") != "verified"
        or not all(
            isinstance(row.get(k), str) and row[k].strip()
            for k in ("consent_ref", "license_ref")
        )
        or not isinstance(row.get("permitted_uses"), list)
        or purpose not in row["permitted_uses"]
        or row.get("withdrawn") is not False
    ):
        raise ValueError(f"Missing current rights for {purpose}")


def build(root, rows, language_id="sgn-UZ-x-pilot"):
    """Explicit split assignments stay stable as the corpus grows. Reject leakage."""
    if not rows:
        raise ValueError("Empty corpus")
    seen, owners, result = set(), {}, []
    for row in sorted(rows, key=lambda x: x["video_id"]):
        require_rights(row, "research-training")
        require_rights(row, "preprocessing")
        for key in (
            "video_id",
            "signer_id",
            "source_group",
            "duplicate_group",
            "language_id",
            "original_text",
            "translated_text",
            "annotator_id",
            "reviewer_id",
        ):
            if not isinstance(row.get(key), str) or row[key].strip().lower() in (
                "",
                "unknown",
                "unverified",
            ):
                raise ValueError(f"Missing verified {key}")
        if (
            row["video_id"] in seen
            or row.get("annotation_status") != "reviewed"
            or row["reviewer_id"] == row["annotator_id"]
        ):
            raise ValueError("Duplicate ID or missing independent review")
        if row["language_id"] != language_id:
            raise ValueError("Signed variety differs from this release")
        seen.add(row["video_id"])
        if not bounds(row.get("sign_ms")) or (
            row.get("speech_ms") is not None and not bounds(row["speech_ms"])
        ):
            raise ValueError("Expected aligned sentence boundaries in milliseconds")
        duration = row.get("duration_ms")
        if (
            type(duration) not in (float, int)
            or not math.isfinite(duration)
            or max(row["sign_ms"][1], (row.get("speech_ms") or [0, 0])[1]) > duration
        ):
            raise ValueError("Segment extends outside the original")
        for key in (
            "non_manual_markers",
            "facial_expression_annotations",
            "gloss_sequence",
        ):
            if not isinstance(row.get(key), list):
                raise TypeError(f"Expected annotation tier {key}")
        if row.get("hand_dominance") not in ("left", "right", "mixed", "unknown"):
            raise ValueError("Invalid hand dominance")
        split = row.get("split")
        if split not in ("train", "validation", "test"):
            raise ValueError("Invalid split")
        media = private_file(root, row["media"])
        sha = digest(media)
        if row.get("sha256") != sha:
            raise ValueError("Original media checksum changed")
        for key, value in (
            ("signer", row["signer_id"]),
            ("source", row["source_group"]),
            ("duplicate", row["duplicate_group"]),
            ("hash", sha),
        ):
            if owners.setdefault((key, value), split) != split:
                raise ValueError(f"{key} crosses splits")
        result.append(row)
    return {
        "schema": 1,
        "dataset_version": hashlib.sha256(document(result)).hexdigest(),
        "sentences": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("annotations", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--language", default="sgn-UZ-x-pilot")
    args = parser.parse_args()
    write_once(
        args.output,
        document(
            build(args.root, json.loads(args.annotations.read_text()), args.language)
        ),
    )
