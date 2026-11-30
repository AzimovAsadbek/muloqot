"""CPU architecture and CTC controls. Labels are procedural motion symbols."""

import argparse
import json
import resource
import statistics
import sys
import time

import torch
from torch import nn
from torch.nn import functional as F


def peak_rss_mib():
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(rss / (1024**2 if sys.platform == "darwin" else 1024), 1)


class CausalCTC(nn.Module):
    def __init__(self, inputs=12, hidden=32, outputs=4):
        super().__init__()
        self.conv = nn.Conv1d(inputs, hidden, 3)
        self.context = nn.Conv1d(hidden, hidden, 3, dilation=2)
        self.head = nn.Linear(hidden, outputs)

    def forward(self, x):
        x = F.relu(self.conv(F.pad(x.transpose(1, 2), (2, 0))))
        x = F.relu(self.context(F.pad(x, (4, 0))))
        return self.head(x.transpose(1, 2))


def collapse(tokens):
    result = []
    previous = None
    for t in tokens:
        if t and t != previous:
            result.append(t)
        previous = t
    return result


def sample(generator):
    target = torch.randint(1, 4, (3,), generator=generator)
    frames = []
    for token in target:
        pattern = F.one_hot(token, 4).float().repeat(3)
        frames.extend(
            [torch.zeros(12)] * 2
            + [pattern] * int(torch.randint(3, 7, (1,), generator=generator))
        )
    x = torch.stack(frames)
    return x + torch.randn(x.shape, generator=generator) * 0.08, target


def benchmark(steps=100):
    torch.manual_seed(721)
    torch.set_num_threads(1)
    model = CausalCTC()
    opt = torch.optim.Adam(model.parameters(), lr=0.008)
    gen = torch.Generator().manual_seed(817)
    for _ in range(steps):
        batch = [sample(gen) for _ in range(12)]
        x = nn.utils.rnn.pad_sequence([v for v, _ in batch], batch_first=True)
        y = torch.stack([v for _, v in batch])
        lens = torch.tensor([len(v) for v, _ in batch])
        out = model(x).log_softmax(-1).transpose(0, 1)
        loss = F.ctc_loss(out, y, lens, torch.full((len(x),), 3), zero_infinity=True)
        opt.zero_grad()
        loss.backward()
        opt.step()
    test = torch.Generator().manual_seed(1812)
    exact = 0
    with torch.inference_mode():
        for _ in range(40):
            x, y = sample(test)
            predicted = model(x[None]).argmax(-1)[0].tolist()
            exact += collapse(predicted) == y.tolist()
        x = torch.randn(1, 32, 12)
        rgb = torch.randn(1, 3, 32, 32, 32)

        class BiLSTM(nn.Module):
            def __init__(self):
                super().__init__()
                self.spatial = nn.Conv2d(3, 12, 3, padding=1)
                self.temporal = nn.LSTM(12, 16, bidirectional=True, batch_first=True)

            def forward(self, video):
                features = self.spatial(video[0].transpose(0, 1)).relu().mean((-1, -2))
                return self.temporal(features[None])[0]

        models = [
            ("causal_tcn_ctc", model, x),
            ("cnn_bilstm", BiLSTM(), rgb),
            (
                "rgb_conv3d",
                nn.Sequential(
                    nn.Conv3d(3, 8, (3, 5, 5), stride=(1, 2, 2)),
                    nn.ReLU(),
                    nn.AdaptiveAvgPool3d(1),
                ),
                rgb,
            ),
            (
                "temporal_transformer",
                nn.TransformerEncoderLayer(12, 3, 48, batch_first=True, dropout=0),
                x,
            ),
        ]
        timings = {}
        for name, net, input_ in models:
            net.eval()
            net(input_)
            measurements = []
            for _ in range(30):
                start = time.perf_counter_ns()
                net(input_)
                measurements.append((time.perf_counter_ns() - start) / 1e6)
            timings[name] = {
                "parameters": sum(p.numel() for p in net.parameters()),
                "median_cpu_ms": round(statistics.median(measurements), 3),
                "p95_cpu_ms": round(sorted(measurements)[28], 3),
            }
        prefix_error = (model(x)[:, :16] - model(x[:, :16])).abs().max().item()
    return {
        "scope": "procedural motion symbols; no language accuracy",
        "torch": torch.__version__,
        "peak_process_rss_mib": peak_rss_mib(),
        "steps": steps,
        "held_out_sequences": 40,
        "exact_sequences": exact,
        "prefix_max_difference": prefix_error,
        "forward_32_frames": timings,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=100)
    print(json.dumps(benchmark(parser.parse_args().steps), indent=2))
