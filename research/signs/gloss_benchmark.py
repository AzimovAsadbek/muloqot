"""Train a small causal CTC on real authored AzSLD gloss sequences, grouped by recording day."""

import argparse
import hashlib
import io
import json
import time
from pathlib import Path

import numpy as np
import torch
from dataset import document, private_file, write_once
from neural import CausalCTC, collapse, peak_rss_mib
from panel import arrays, read_panel, recording_day
from torch import nn
from torch.nn import functional as F


class CTCStream:
    """Keep the six preceding feature vectors and the CTC blank/repeat state."""

    def __init__(self, model):
        self.model = model.eval()
        self.cache = None
        self.previous = 0
        self.sequence = 0
        self.closed = False

    @torch.inference_mode()
    def push(self, seq, chunk):
        if self.closed or seq != self.sequence or not 1 <= len(chunk) <= 32:
            self.cancel()
            raise ValueError("Stream interrupted or chunk exceeds backpressure limit")
        x = chunk if self.cache is None else torch.cat([self.cache, chunk])
        logits = self.model(x[None])[0, -len(chunk) :]
        tokens = []
        for value in logits.argmax(-1).tolist():
            if value and value != self.previous:
                tokens.append(value)
            self.previous = value
        self.cache = x[-6:].clone()
        self.sequence += len(chunk)
        return tokens

    def cancel(self):
        self.closed = True
        self.cache = None

    def finish(self):
        if self.closed:
            raise ValueError("Stream closed")
        self.cancel()


def distance(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        curr = [i]
        for j, y in enumerate(b, 1):
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + int(x != y)))
        prev = curr
    return prev[-1]


def train(root, checkpoint=None):
    torch.set_num_threads(1)
    rows = read_panel(root)
    feats = [torch.tensor(arrays(root, r)[1]["fusion"]) for r in rows]
    words = []
    for row in rows:
        ann = json.loads(private_file(root, row["annotation"]).read_text())
        tags = sorted(
            (t for t in ann["tags"] if "frameRange" in t), key=lambda t: t["frameRange"]
        )
        words.append([t["name"] for t in tags])
    # Fixed split by calendar day; no other view or session on that date in training.
    days = sorted(set(map(recording_day, rows)))
    test_days = set(days[::3])
    train_ids = [i for i, r in enumerate(rows) if recording_day(r) not in test_days]
    test_ids = [i for i, r in enumerate(rows) if recording_day(r) in test_days]
    vocab = sorted({w for i in train_ids for w in words[i]})
    ids = {token: i + 1 for i, token in enumerate(vocab)}
    targets = [torch.tensor([ids[w] for w in words[i]]) for i in train_ids]
    lengths = torch.tensor([len(feats[i]) for i in train_ids])
    y_lengths = torch.tensor([len(y) for y in targets])
    torch.manual_seed(607)
    model = CausalCTC(feats[0].shape[1], 32, len(ids) + 1)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.004)
    x = nn.utils.rnn.pad_sequence([feats[i] for i in train_ids], batch_first=True)
    started = time.perf_counter()
    for _ in range(160):
        out = model(x).log_softmax(-1).transpose(0, 1)
        loss = F.ctc_loss(
            out, torch.cat(targets), lengths, y_lengths, zero_infinity=False
        )
        if not torch.isfinite(loss):
            raise ValueError("Impossible CTC target for sampling rate")
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    model_card = {
        "model": "azsld-causal-ctc-v1",
        "language": "sgn-AZ-x-azsld",
        "scope": "foreign-benchmark",
        "extractor": "mediapipe-holistic-0.10.21",
        "features": "fusion-v1",
        "seed": 607,
        "epochs": 160,
        "inputs": feats[0].shape[1],
        "vocab": vocab,
        "torch": str(torch.__version__),
        "training_inputs": [rows[i]["sha256"] for i in train_ids],
        "annotation_inputs": [
            hashlib.sha256(
                private_file(root, rows[i]["annotation"]).read_bytes()
            ).hexdigest()
            for i in train_ids
        ],
        "source": "https://zenodo.org/records/14222948",
    }
    if checkpoint:
        buffer = io.BytesIO()
        np.savez_compressed(
            buffer,
            metadata=np.frombuffer(document(model_card), dtype=np.uint8),
            **{k: v.detach().cpu().numpy() for k, v in model.state_dict().items()},
        )
        write_once(checkpoint, buffer.getvalue())
    errors, tokens, exact = 0, 0, 0
    speed = []
    for i in test_ids:
        stream = CTCStream(model)
        pred = []
        begin = time.perf_counter()
        for offset in range(0, len(feats[i]), 4):
            pred.extend(stream.push(offset, feats[i][offset : offset + 4]))
        stream.finish()
        speed.append((time.perf_counter() - begin) * 1000)
        with torch.inference_mode():
            assert pred == collapse(model(feats[i][None]).argmax(-1)[0].tolist())
        decoded = [vocab[idx - 1] for idx in pred]
        errors += distance(decoded, words[i])
        exact += int(decoded == words[i])
        tokens += len(words[i])
    return {
        "data": "AzSLD; closed diagnostic; signer independence unknown",
        "train_recordings": len(train_ids),
        "test_recordings": len(test_ids),
        "train_days": len(days) - len(test_days),
        "test_days": len(test_days),
        "vocabulary_from_training": len(vocab),
        "test_gloss_tokens": tokens,
        "edit_errors": errors,
        "gloss_error_rate": round(errors / tokens, 4),
        "exact_sequences": exact,
        "epochs": 160,
        "peak_process_rss_mib": peak_rss_mib(),
        "all_streams_equal_offline": True,
        "median_stream_cpu_ms": round(float(np.median(speed)), 3),
        "total_seconds": round(time.perf_counter() - started, 2),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument(
        "--checkpoint", type=Path, help="New private NPZ file; never use room media"
    )
    args = parser.parse_args()
    print(json.dumps(train(args.root, args.checkpoint), indent=2))
