"""Fetch a deterministic small diagnostic panel, one view per AzSLD recording."""

import argparse
import json
import random
import struct
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from azsld import Archive
from dataset import digest, document, write_once

SOURCE = "https://zenodo.org/records/14222948"


def fetch(root, entry):
    name = Path(entry.filename)
    target = root / "originals" / name.relative_to("AzSLD_Sentences")
    if not target.is_file():
        # Every worker needs its own seekable range reader; reuse the same central directory info.
        with Archive() as reader:
            reader.seek(entry.header_offset)
            header = reader.read(30)
            if header[:4] != b"PK\x03\x04":
                raise ValueError("Invalid ZIP local header")
            name_size, extra_size = struct.unpack_from("<HH", header, 26)
            reader.seek(entry.header_offset + 30 + name_size + extra_size)
            packed = reader.read(entry.compress_size)
        if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise ValueError("Unexpected ZIP compression")
        data = zlib.decompress(packed, -15) if entry.compress_type else packed
        if len(data) != entry.file_size or zlib.crc32(data) != entry.CRC:
            raise ValueError("Invalid member checksum")
        write_once(target, data)
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    root = args.root
    with zipfile.ZipFile(Archive()) as archive:
        plan = []
        for label in ("1", "2", "3"):
            candidates = sorted(
                n
                for n in archive.namelist()
                if n.startswith(f"AzSLD_Sentences/{label}/Cam1/") and n.endswith(".mp4")
            )
            for media in random.Random(731 + int(label)).sample(candidates, 4):
                ann = media.replace("/Cam1/", "/ann/") + ".json"
                plan.append((label, archive.getinfo(media), archive.getinfo(ann)))
        jobs = [archive.getinfo("AzSLD_Sentences/sentence_list.csv")]
        for _, video, ann in plan:
            jobs.extend((ann, video))
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda x: fetch(root, x), jobs))
    rows = []
    for i, (label, video, ann) in enumerate(plan):
        media = Path(video.filename).relative_to("AzSLD_Sentences")
        rel = Path("originals") / media
        rows.append(
            {
                "video_id": f"az-diag-{i + 1:02d}",
                "class_id": label,
                "media": str(rel),
                "annotation": str(
                    Path("originals")
                    / Path(ann.filename).relative_to("AzSLD_Sentences")
                ),
                "sha256": digest(root / rel),
                "language_id": "sgn-AZ-x-azsld",
                "license_ref": SOURCE,
                "consent_ref": SOURCE,
                "consent_status": "granted",
                "license_status": "verified",
                "withdrawn": False,
                "permitted_uses": ["preprocessing", "foreign-benchmark"],
            }
        )
    output = root / "diagnostic-panel.json"
    if output.exists():
        if json.loads(output.read_text()) != rows:
            raise ValueError("Existing panel differs")
    else:
        write_once(output, document(rows))
    print(f"{len(rows)} unique recordings, one angle each")


if __name__ == "__main__":
    main()
