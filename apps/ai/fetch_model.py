"""Install the pinned Uzbek model with an atomic rename. Run from any directory."""

from __future__ import annotations

import argparse
import hashlib
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

NAME = "vosk-model-small-uz-0.22"
SHA256 = "ffb77328df64f222a3fac6e368e0baff9dc1258f11b6b5ca5deaa82e5f688e6a"
URL = "https://alphacephei.com/vosk/models/" + NAME + ".zip"


def install(root: Path, archive: Path | None):
    root.mkdir(parents=True, exist_ok=True)
    destination = root / NAME
    if (destination / ".checksum").is_file() and (
        destination / ".checksum"
    ).read_text() == SHA256:
        return destination
    if destination.exists():
        raise SystemExit(
            "An existing model directory needs inspection: " + str(destination)
        )
    with tempfile.TemporaryDirectory(dir=root) as workspace:
        temp = Path(workspace)
        if archive is None:
            archive = temp / "model.zip"
            with (
                urllib.request.urlopen(URL, timeout=90) as source,
                archive.open("wb") as out,
            ):
                shutil.copyfileobj(source, out)
        with archive.open("rb") as source:
            digest = hashlib.sha256()
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != SHA256:
            raise SystemExit("Model checksum mismatch")
        with zipfile.ZipFile(archive) as bundle:
            for entry in bundle.infolist():
                parts = Path(entry.filename).parts
                if not parts or parts[0] != NAME or ".." in parts:
                    raise SystemExit("Invalid archive path")
            bundle.extractall(temp)
        (temp / NAME / ".checksum").write_text(SHA256)
        (temp / NAME).rename(destination)
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--root", type=Path, default=Path(__file__).resolve().parents[2] / "models"
    )
    parser.add_argument("--archive", type=Path)
    args = parser.parse_args()
    print(install(args.root, args.archive))
