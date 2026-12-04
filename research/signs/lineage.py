"""Check a private release and its declared derivatives against the live rights register."""

import argparse
import hashlib
import json
import re
from pathlib import Path

from dataset import digest, document, private_file, require_rights


def audit(root, release, current, artifacts, now=None):
    rows = release["sentences"]
    if (
        not rows
        or release.get("dataset_version") != hashlib.sha256(document(rows)).hexdigest()
    ):
        raise ValueError("Release digest mismatch")
    rights = {row["video_id"]: row for row in current}
    if len(rights) != len(current):
        raise ValueError("Duplicate current rights record")
    sources, held = set(), set()
    for row in rows:
        sha = row["sha256"]
        if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{64}", sha):
            raise ValueError("Invalid source digest")
        sources.add(sha)
        active = rights.get(row["video_id"])
        if not active or any(
            active.get(key) != row.get(key)
            for key in ("sha256", "consent_ref", "license_ref", "language_id")
        ):
            held.add(sha)
            continue
        try:
            for purpose in ("research-training", "preprocessing"):
                require_rights(active, purpose, now)
        except ValueError:
            held.add(sha)

    # A dataset version also serves as a parent for artifacts built from the whole release.
    version = release["dataset_version"]
    parents = {version: sources}
    for artifact in artifacts:
        path = private_file(root, artifact["path"])
        sha = digest(path)
        inputs = artifact.get("inputs")
        if artifact.get("sha256") != sha or sha in parents or sha in sources:
            raise ValueError("Changed or duplicate derivative")
        if (
            not isinstance(inputs, list)
            or not inputs
            or not all(isinstance(i, str) for i in inputs)
        ):
            raise ValueError("Derivative needs explicit input digests")
        parents[sha] = set(inputs)

    known = sources | parents.keys()
    if any(dep not in known for deps in parents.values() for dep in deps):
        raise ValueError("Unregistered parent")
    done, visiting = set(), set()

    def check(sha):
        if sha in sources or sha in done:
            return
        if sha in visiting:
            raise ValueError("Cyclic lineage")
        visiting.add(sha)
        for dep in parents[sha]:
            check(dep)
        if held.intersection(parents[sha]):
            held.add(sha)
        visiting.remove(sha)
        done.add(sha)

    for sha in parents:
        check(sha)
    return {
        "dataset_version": version,
        "release_eligible": version not in held,
        "source_count": len(sources),
        "held_sources": sorted(held.intersection(sources)),
        "held_derivatives": sorted(held.intersection(parents) - {version}),
        "checked_derivatives": len(artifacts),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "root", type=Path, help="Private root containing the derivative files"
    )
    for name in ("release", "current_rights", "artifacts"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    result = audit(
        args.root,
        *(
            json.loads(p.read_text())
            for p in (args.release, args.current_rights, args.artifacts)
        ),
    )
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["release_eligible"] else 2)
