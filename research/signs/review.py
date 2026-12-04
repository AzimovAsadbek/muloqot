"""Generate a private, offline error-review player beside the licensed originals."""

import argparse
from pathlib import Path
from urllib.parse import quote

from dataset import private_file, write_once
from decode import decode
from panel import arrays, held_out, language_material, read_panel
from review_page import render_player
from temporal import rank


def build_player(root, checkpoint):
    rows = read_panel(root)
    texts = language_material(root)
    features = [arrays(root, row)[1]["fusion"] for row in rows]
    panel = []
    for i, row in enumerate(rows):
        refs = [
            (other["class_id"], features[j])
            for j, other in enumerate(rows)
            if held_out(row, other)
        ]
        candidate = rank(features[i], refs)[0][0]
        final = list(decode(root, checkpoint, row["video_id"]))[-1]
        media = private_file(root, row["media"]).relative_to(root.resolve())
        panel.append(
            {
                "id": row["video_id"],
                "media": quote(media.as_posix()),
                "reference": texts[row["class_id"]],
                "candidate": texts[candidate],
                "correct": candidate == row["class_id"],
                "glosses": final["glosses"],
            }
        )
    return render_player(panel)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("checkpoint", type=Path)
    p.add_argument("--name", default="review.html")
    args = p.parse_args()
    if Path(args.name).name != args.name or not args.name.endswith(".html"):
        p.error("Choose an HTML basename inside the private corpus")
    write_once(args.root / args.name, build_player(args.root, args.checkpoint))
