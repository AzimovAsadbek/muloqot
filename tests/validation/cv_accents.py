"""Prepare private eval manifests from the CC0 Common Voice 17 Uzbek test split."""

import argparse
import hashlib
import io
import json
from collections import defaultdict
from math import gcd
from pathlib import Path

import pyarrow.parquet as pq
import soundfile as sf
from scipy.signal import resample_poly

# Only explicit, single-region/self-described labels. Keep broad labels separate.
GROUPS = {
    "Namangan": "namangan",
    "Mingbuloq": "mingbuloq",
    "Northern Uzbek": "northern",
    "Toshkent shevasi": "toshkent",
    "Ташкентский": "toshkent",
    "Xorazm shevasi": "xorazm",
    "Xorazm": "xorazm",
    "tuğma õzbek,Qashqadaryo,Qarshi,Qaşqadaryo,Qarşi": "qashqadaryo",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shard", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(mode=0o700, exist_ok=False)
    groups = defaultdict(lambda: defaultdict(list))
    for batch in pq.ParquetFile(args.shard).iter_batches(batch_size=24):
        for row in batch.to_pylist():
            key = GROUPS.get(row["accent"])
            if not key or not row["client_id"] or not row["sentence"].strip():
                continue
            data = row["audio"]["bytes"]
            with sf.SoundFile(io.BytesIO(data)) as wav:
                if not 0 < len(wav) <= wav.samplerate * 10:
                    continue
            rank = hashlib.sha256(data).hexdigest()
            groups[key][row["client_id"]].append((rank, data, row["sentence"]))
    for key, speakers in sorted(groups.items()):
        # Give each contributor a first turn before selecting a second clip.
        rounds = sorted(
            (i, rank, who, data, text)
            for who, clips in speakers.items()
            for i, (rank, data, text) in enumerate(sorted(clips))
        )
        chosen = rounds[:24]
        directory = args.output / key
        directory.mkdir()
        with (directory / "manifest.jsonl").open("x") as manifest:
            for i, (_, _, _, data, text) in enumerate(chosen):
                pcm, rate = sf.read(io.BytesIO(data), always_2d=True)
                div = gcd(rate, 16000)
                mono = resample_poly(pcm.mean(axis=1), 16000 // div, rate // div)
                name = f"{i:03d}.wav"
                sf.write(directory / name, mono, 16000, subtype="PCM_16")
                print(json.dumps({"audio": name, "reference": text}), file=manifest)
        print(
            json.dumps(
                {
                    "group": key,
                    "eligible": len(rounds),
                    "clips": len(chosen),
                    "contributors": len({r[2] for r in chosen}),
                }
            )
        )


if __name__ == "__main__":
    main()
