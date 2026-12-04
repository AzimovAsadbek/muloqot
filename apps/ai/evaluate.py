"""Utterance-level Uzbek ASR evaluation for a consented local JSONL manifest."""

import argparse
import io
import json
import math
import re
import statistics
import time
import unicodedata
import urllib.parse
import urllib.request
import wave
from pathlib import Path


def words(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    text = re.sub("[‘’ʻʼ`]", "'", text)
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*'?", text, re.UNICODE)


def edits(reference, hypothesis):
    previous = list(range(len(hypothesis) + 1))
    for i, left in enumerate(reference, 1):
        row = [i]
        for j, right in enumerate(hypothesis, 1):
            row.append(
                min(row[-1] + 1, previous[j] + 1, previous[j - 1] + (left != right))
            )
        previous = row
    return previous[-1]


def post(base, path, data, mime):
    req = urllib.request.Request(
        base + path, data=data, headers={"Content-Type": mime}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        return response.read()


def speech_smoke(base):
    phrase = "Salom. Bugun havo yaxshi."
    payload = json.dumps({"text": phrase, "rate": 1}).encode()
    audio = post(base, "/synthesize", payload, "application/json")
    with wave.open(io.BytesIO(audio), "rb") as source:
        rate = source.getframerate()
        assert source.getsampwidth() == 2 and source.getnchannels() == 1
        pcm = source.readframes(source.getnframes())
    assert len(pcm) > 3200 and any(pcm)
    # A deterministic resample for this synthetic smoke fixture.
    output = io.BytesIO()
    with wave.open(output, "wb") as dest:
        dest.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        count = len(pcm) // 2
        samples = bytearray()
        for i in range(count * 16000 // rate):
            k = i * rate // 16000
            samples.extend(pcm[2 * k : 2 * k + 2])
        dest.writeframes(samples)
    result = json.loads(post(base, "/transcribe", output.getvalue(), "audio/wav"))
    if not result["text"].strip() or result["confidence"] is None:
        raise RuntimeError("Synthetic audio did not produce scored words")
    print(
        json.dumps(
            {
                "fixture": "synthetic",
                "seconds": round(len(pcm) / (rate * 2), 2),
                **result,
            },
            ensure_ascii=False,
        )
    )


def evaluate(base, manifest):
    total_words = total_errors = 0
    latencies = []
    mismatches = low_confidence = high_confidence_mismatch = empty = 0
    for line in manifest.read_text().splitlines():
        item = json.loads(line)
        audio = (manifest.parent / item["audio"]).read_bytes()
        start = time.monotonic()
        result = json.loads(post(base, "/transcribe", audio, "audio/wav"))
        latencies.append(time.monotonic() - start)
        reference = words(item["reference"])
        total_words += len(reference)
        errors = edits(reference, words(result["text"]))
        total_errors += errors
        mismatches += errors > 0
        if not result["text"].strip():
            empty += 1
        elif result["confidence"] is None or result["confidence"] < 0.78:
            low_confidence += 1
        elif errors:
            high_confidence_mismatch += 1
    if not total_words:
        raise ValueError("Supply a manifest with reference words")
    print(
        json.dumps(
            {
                "utterances": len(latencies),
                "reference_words": total_words,
                "word_edits": total_errors,
                "reference_mismatches": mismatches,
                "empty": empty,
                "nonempty_drafts": len(latencies) - empty,
                "low_or_missing_confidence_below_0_78": low_confidence,
                "high_confidence_reference_mismatches": high_confidence_mismatch,
                "wer": total_errors / total_words,
                "p50_seconds": statistics.median(latencies),
                "p95_seconds": sorted(latencies)[math.ceil(len(latencies) * 0.95) - 1],
            }
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--smoke", action="store_true")
    group.add_argument("--manifest", type=Path)
    args = parser.parse_args()
    if urllib.parse.urlsplit(args.url).hostname not in {
        "127.0.0.1",
        "localhost",
        "::1",
    }:
        parser.error(
            "Run the evaluation next to the private inference worker on loopback"
        )
    if args.smoke:
        speech_smoke(args.url)
    else:
        evaluate(args.url, args.manifest)
