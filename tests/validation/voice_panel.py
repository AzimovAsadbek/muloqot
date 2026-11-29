"""Generate a private, blinded Uzbek listening panel with two local engines."""

import argparse
import io
import json
import secrets
import statistics
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf

PHRASES = (
    "Iltimos, biroz sekinroq gapiring.",
    "Men sizni tushundim.",
    "Ertaga soat 14:30 da uchrashamiz.",
    "Qo‘ng‘iroq uzildi, qayta kiring.",
    "Yo‘l haqi 12 500 so‘m.",
    "Bugun havo minus besh daraja.",
    "Harorat -5 daraja.",
    "Natija 4.5 foiz.",
)
FRONTEND = """
import {readFileSync} from 'node:fs';
const {phonemize, splitSentences} = await import(process.argv[1]);
const text=JSON.parse(readFileSync(0,'utf8'));
console.log(JSON.stringify(text.map(phrase => splitSentences(phrase).map(phonemize))));
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--worker", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    if urllib.parse.urlsplit(args.worker).hostname not in (
        "127.0.0.1",
        "localhost",
        "::1",
    ):
        parser.error("Use a local worker")
    args.output.mkdir(mode=0o700, exist_ok=False)
    frontend = (args.model_dir / "uz-frontend.mjs").resolve()
    tokenized = json.loads(
        subprocess.run(
            ["node", "--input-type=module", "-e", FRONTEND, frontend.as_uri()],
            input=json.dumps(PHRASES),
            text=True,
            capture_output=True,
            check=True,
        ).stdout
    )
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    model = ort.InferenceSession(
        str(args.model_dir / "ovoz-tts-v1.onnx"),
        opts,
        providers=["CPUExecutionProvider"],
    )
    key, timings = [], {"espeak": [], "ovoz": []}
    for phrase, pieces in zip(PHRASES, tokenized, strict=True):
        for voice, samples in timings.items():
            start = time.perf_counter()
            if voice == "espeak":
                req = urllib.request.Request(
                    args.worker + "/synthesize",
                    data=json.dumps({"text": phrase, "rate": 1}).encode(),
                    headers={"Content-Type": "application/json"},
                )
                with urllib.request.urlopen(req, timeout=15) as response:
                    pcm, rate = sf.read(io.BytesIO(response.read()))
            else:
                chunks = []
                for piece in pieces:
                    inputs = {
                        "tokens": np.array([piece["ids"]], np.int64),
                        "stress": np.array([piece["stress"]], np.int64),
                        "voice": np.array([0], np.int64),
                        "speed": np.array([1], np.float32),
                        "pitch_shift": np.array([0], np.float32),
                        "pitch_range": np.array([1], np.float32),
                    }
                    chunks.append(model.run(["audio"], inputs)[0].flatten())
                pcm, rate = np.concatenate(chunks), 24000
            samples.append((time.perf_counter() - start) * 1000)
            rms = np.sqrt(np.mean(np.square(pcm)))
            if not len(pcm) or not np.isfinite(rms) or rms <= 0:
                raise ValueError("Empty or invalid voice output")
            pcm = pcm * min(0.08 / rms, 0.98 / np.max(np.abs(pcm)))
            code = secrets.token_hex(6)
            sf.write(args.output / (code + ".wav"), pcm, rate, subtype="PCM_16")
            key.append({"code": code, "voice": voice, "phrase": phrase})
    secrets.SystemRandom().shuffle(key)
    (args.output / "facilitator.json").write_text(json.dumps(key, ensure_ascii=False))
    for voice, values in timings.items():
        print(
            json.dumps(
                {
                    "voice": voice,
                    "rendered": len(values),
                    "median_ms": round(statistics.median(values), 1),
                    "max_ms": round(max(values), 1),
                }
            )
        )


if __name__ == "__main__":
    main()
