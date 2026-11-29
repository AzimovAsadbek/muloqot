"""Select licensed USC test recordings in private local storage. Requires pyarrow."""

import argparse
import hashlib
import heapq
import io
import json
import wave
from pathlib import Path

import pyarrow.parquet as pq


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("shards", type=Path, nargs="+")
    parser.add_argument("--count", type=int, default=200)
    args = parser.parse_args()
    if args.count < 1:
        parser.error("--count must be positive")
    args.output.mkdir(mode=0o700, exist_ok=False)
    selected = []
    total = eligible = 0
    for shard in args.shards:
        for batch in pq.ParquetFile(shard).iter_batches(batch_size=24):
            for row in batch.to_pylist():
                total += 1
                data = row["audio"]["bytes"]
                with wave.open(io.BytesIO(data), "rb") as wav:
                    if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (
                        1,
                        2,
                        16000,
                    ):
                        continue
                    frames = wav.getnframes()
                if not 1 <= frames <= 160000 or not row["sentence"].strip():
                    continue
                eligible += 1
                rank = int.from_bytes(
                    hashlib.sha256(row["id"].encode()).digest(), "big"
                )
                item = (-rank, data, row["sentence"], frames)
                if len(selected) < args.count:
                    heapq.heappush(selected, item)
                elif item[0] > selected[0][0]:
                    heapq.heapreplace(selected, item)
    with (args.output / "manifest.jsonl").open("x") as manifest:
        for i, (_, data, sentence, _) in enumerate(sorted(selected, reverse=True)):
            name = f"{i:04d}.wav"
            (args.output / name).write_bytes(data)
            print(
                json.dumps({"audio": name, "reference": sentence}, ensure_ascii=False),
                file=manifest,
            )
    print(
        json.dumps(
            {
                "rows": total,
                "eligible": eligible,
                "selected": len(selected),
                "audio_seconds": sum(item[3] for item in selected) / 16000,
            }
        )
    )


if __name__ == "__main__":
    main()
