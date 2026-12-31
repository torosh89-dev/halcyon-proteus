#!/usr/bin/env python3
"""Scores a boat finder on pictures it has never seen, against outlines drawn by people.

    python3 score_detector.py data.json crews.onnx [another.onnx ...] [--split test]

Counts boats at least a fifth of the picture wide: smaller ones aren't in the next lane.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from detect import Boats


def share(a, b):
    """Overlap of two boxes: 1 is a perfect match."""
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    i = max(w, 0) * max(h, 0)
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)


def score(net, items, wide=0.2):
    found = total = false = 0
    ends = []
    for o in items:
        im = cv2.imread(o["file"])
        h, w = im.shape[:2]
        truth = [(b[0] * w, b[2] * h, b[1] * w, b[3] * h, b[4]) for b in o["boats"]]
        got, used = net(im), set()
        for t in truth:
            if t[4] or t[2] - t[0] < wide * w:
                continue
            total += 1
            # Level or behind is judged along the boat, so a box that includes the crew's heads still counts if its ends are right.
            best = max((i for i in range(len(got)) if i not in used), key=lambda i: along(got[i], t), default=None)
            if best is not None and along(got[best], t) > 0.6:
                found += 1
                used.add(best)
                ends += [(got[best][0] - t[0]) / (t[2] - t[0]), (got[best][2] - t[2]) / (t[2] - t[0])]
        false += sum(1 for i, g in enumerate(got) if i not in used and g[2] - g[0] >= wide * w and not any(share(g, t) > 0.1 or inside(g, t) > 0.5 for t in truth))
    return {"boats": total, "found": found, "false": false, "pictures": len(items), "ends": np.array(ends)}


def along(a, b):
    """Overlap along the boat, for boxes that also overlap up and down."""
    if min(a[3], b[3]) <= max(a[1], b[1]):
        return 0.0
    return max(0.0, min(a[2], b[2]) - max(a[0], b[0])) / (max(a[2], b[2]) - min(a[0], b[0]))


def inside(a, b):
    return max(min(a[2], b[2]) - max(a[0], b[0]), 0) * max(min(a[3], b[3]) - max(a[1], b[1]), 0) / max((a[2] - a[0]) * (a[3] - a[1]), 1e-6)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data")
    ap.add_argument("models", nargs="+")
    ap.add_argument("--split", default="test")
    ap.add_argument("--score", type=float, default=0.3)
    ap.add_argument("--wide", type=float, default=0.2)
    ap.add_argument("--save", help="write the end errors here, for the race simulator")
    a = ap.parse_args()
    here = Path(a.data).parent
    items = [{**o, "file": str(here / o["file"])} for o in json.loads(Path(a.data).read_text()) if o["split"] == a.split and o.get("row", 1)]
    for m in a.models:
        r = score(Boats(m, score=a.score), items, a.wide)
        e = np.abs(r["ends"])
        print(f'{Path(m).stem}: found {r["found"]} of {r["boats"]} boats ({r["found"] / r["boats"]:.0%}), {r["false"]} false in {r["pictures"]} pictures. '
              f'Boat ends out by {np.median(e):.1%} of its length (median), {np.quantile(e, .9):.1%} (worst tenth)')
        if a.save:
            Path(a.save).write_text(json.dumps({"found": round(r["found"] / r["boats"], 3), "ends": [round(float(v), 4) for v in r["ends"]]}))


if __name__ == "__main__":
    main()
