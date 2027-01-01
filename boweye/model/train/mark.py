"""Mark a model against an exam, by both sets of rules (score.py, warn.py).

    python3 mark.py ../boweye.pt ../exam/main.json PHOTOS [conf]

PHOTOS is a folder with each photo as <name>.jpg (see ../README.md for where they come from). conf is one number, or a kind at a
time: log=0.3,else=0.1. The default is what the pod uses, and boxes are merged as the pod merges them.
For a converted model, give its folder (boweye_imx_model, in convert.py's OUT) and use the Python that convert.py ran in.
"""
import json
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[2])]
import score  # noqa: E402
import warn  # noqa: E402
from boweye import OWN, enough, single  # noqa: E402


def see(model, photo, low=.05):
    """(detections, (width, height) as the camera sees it)"""
    r = model.predict(str(photo), imgsz=640, conf=low, iou=.6, max_det=100, device="cpu", verbose=False)[0]
    h, w = r.orig_shape
    return [(*b, int(c), float(p)) for b, c, p in zip(r.boxes.xyxyn.tolist(), r.boxes.cls.tolist(), r.boxes.conf.tolist())], (w * 640 / max(w, h), h * 640 / max(w, h))


def main():
    from ultralytics import YOLO
    model, truth, photos = YOLO(sys.argv[1], task="detect"), json.loads(Path(sys.argv[2]).read_text()), Path(sys.argv[3])
    conf = OWN["score"]
    if len(sys.argv) > 4:
        conf = {k: float(v) for k, v in (x.split("=") for x in sys.argv[4].split(","))} if "=" in sys.argv[4] else float(sys.argv[4])
    there = {k: v for k, v in truth.items() if (photos / f"{k}.jpg").exists()}
    print(f"{len(there)} of {len(truth)} photos found")
    rows = []
    for name, boxes in there.items():
        found, px = see(model, photos / f"{name}.jpg")
        rows.append((boxes, [list(p) for p in single([p for p in found if p[5] >= enough(conf, score.NAMES[p[4]])])], px))
    r = score.total(rows)
    low, high = score.wilson(round(r["recall"] * r["hazards"]), r["hazards"])
    print(f"seen {r['recall']:.1%} of {r['hazards']} ({low:.1%} to {high:.1%}), rightly named {r['named']:.1%}")
    print(f"warnings that were real {r['precision']:.1%} ({r['false']} false); hazard-free photos kept quiet {r['clean']:.1%} of {r['clean_n']}")
    print("by kind (number, seen, named):", {k: v for k, v in r["by"].items() if v[0]})
    warn.show(rows)


if __name__ == "__main__":
    main()
