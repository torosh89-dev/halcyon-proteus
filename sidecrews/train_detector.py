#!/usr/bin/env python3
"""Teaches the boat finder what rowing boats look like. Run it on a computer, not on Proteus.

    python3 train_detector.py data.json --yolox ../YOLOX --start yolox_tiny.pth --out crews.onnx

data.json: [{"file": "a.jpg", "split": "train" or "validation" or "test", "boats": [[x0, x1, y0, y1, group], ...]}]
Boxes are 0-1 across and down the picture. group is 1 if the box holds several boats together.
To go on training a finished one with your own clips, start from its .onnx or .pth and add --tune.

"test" pictures are never opened here. Score them with score_detector.py, once, at the end.
"""
import argparse
import json
import random
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch

SIZE = 416
SHAPE = {"nano": (0.33, 0.25, True), "tiny": (0.33, 0.375, False)}


def build(name, yolox, start=None):
    sys.path.insert(0, str(yolox))
    from yolox.models import YOLOPAFPN, YOLOX, YOLOXHead
    deep, wide, dw = SHAPE[name]
    net = YOLOX(YOLOPAFPN(deep, wide, depthwise=dw), YOLOXHead(1, wide, depthwise=dw))
    for m in net.modules():
        if isinstance(m, torch.nn.BatchNorm2d):
            m.eps, m.momentum = 1e-3, 0.03
    net.head.initialize_biases(1e-2)
    if start and str(start).endswith(".onnx"):
        from_onnx(net, start)
    elif start:
        w = torch.load(start, map_location="cpu", weights_only=True)
        w = w.get("model", w)
        for k in list(w):
            if "cls_preds" in k and w[k].shape[0] == 80:
                w[k] = w[k][8:9]                               # keep only what it knows about "boat"
        net.load_state_dict(w)
    return net


def from_onnx(net, path):
    """Gets the weights back out of a finished .onnx. Its batch-norms were folded into the convolutions, so they're set to do nothing. Use with --tune."""
    import onnx
    from onnx import numpy_helper
    g = onnx.load(path).graph
    w = {i.name: numpy_helper.to_array(i) for i in g.initializer}
    done, order = [n for n in g.node if n.op_type == "Conv"], []
    parts = {m.conv: m.bn for m in net.modules() if hasattr(m, "conv") and hasattr(m, "bn")}
    hooks = [m.register_forward_hook(lambda m, *_: order.append(m)) for m in net.modules() if isinstance(m, torch.nn.Conv2d)]
    with torch.no_grad():
        net.eval()(torch.zeros(1, 3, SIZE, SIZE))
        for h in hooks:
            h.remove()
        assert len(order) == len(done), "that .onnx is a different shape of model"
        for m, n in zip(order, done):
            k, b = torch.tensor(w[n.input[1]]), torch.tensor(w[n.input[2]])
            assert k.shape == m.weight.shape
            m.weight.copy_(k)
            if m in parts:
                bn = parts[m]
                bn.weight.fill_(1)
                bn.bias.copy_(b)
                bn.running_mean.zero_()
                bn.running_var.fill_(1 - bn.eps)
            else:
                m.bias.copy_(b)


def load(o, k=SIZE * 1.6):
    im = cv2.imread(o["file"])
    s = min(1, k / max(im.shape[:2]))
    im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    h, w = im.shape[:2]
    return im, np.array([[b[0] * w, b[2] * h, b[1] * w, b[3] * h] for b in o["boats"] if not b[4]], np.float32).reshape(-1, 4)


def fit(im, box, rnd=None):
    """Onto a square, the way detect.py does it. rnd: also move, zoom, mirror and recolour it."""
    h, w = im.shape[:2]
    k, dx, dy = min(SIZE / w, SIZE / h), 0, 0
    if rnd:
        k *= rnd.uniform(0.5, 1.6)
        dx, dy = (rnd.uniform(min(0, SIZE - v * k), max(0, SIZE - v * k)) for v in (w, h))
        if rnd.random() < 0.5:
            im, box = im[:, ::-1], np.stack([w - box[:, 2], box[:, 1], w - box[:, 0], box[:, 3]], 1)
        tilt = np.radians(rnd.gauss(0, 2.5))
    else:
        tilt = 0
    c, s = np.cos(tilt) * k, np.sin(tilt) * k
    M = np.float32([[c, -s, dx], [s, c, dy]])
    out = cv2.warpAffine(im, M, (SIZE, SIZE), borderValue=(114, 114, 114))
    if len(box):
        p = np.stack([box[:, [0, 2, 2, 0]], box[:, [1, 1, 3, 3]]], -1) @ M[:, :2].T + M[:, 2]
        full = np.concatenate([p.min(1), p.max(1)], 1)
        cut = full.clip(0, SIZE)
        area = lambda b: (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])
        box = cut[(area(cut) > 0.15 * area(full)) & (cut[:, 2] - cut[:, 0] > 6)]
    if rnd:
        hsv = cv2.cvtColor(out, cv2.COLOR_BGR2HSV).astype(np.float32)
        hsv[..., 0] = (hsv[..., 0] + rnd.uniform(-6, 6)) % 180
        hsv[..., 1:] *= [rnd.uniform(0.5, 1.5), rnd.uniform(0.5, 1.4)]
        out = cv2.cvtColor(hsv.clip(0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
        if rnd.random() < 0.15:
            out = cv2.GaussianBlur(out, (0, 0), rnd.uniform(0.5, 1.6))        # spray on the window, or motion
    return out, box


class Data(torch.utils.data.Dataset):
    def __init__(self, items):
        self.items, self.turn = items, 0

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        rnd = random.Random(self.turn * 100003 + i)
        im, box = fit(*load(self.items[i]), rnd)
        t = np.zeros((20, 5), np.float32)
        for j, (a, b, c, d) in enumerate(box[:20]):
            t[j] = 0, (a + c) / 2, (b + d) / 2, c - a, d - b
        return torch.from_numpy(im.transpose(2, 0, 1).copy()).float(), torch.from_numpy(t)


def export(net, out):
    net = net.eval()
    net.head.decode_in_inference = False                       # detect.py does this part itself
    torch.onnx.export(net, torch.zeros(1, 3, SIZE, SIZE), out, opset_version=11, input_names=["images"], output_names=["output"], dynamo=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data")
    ap.add_argument("--yolox", required=True)
    ap.add_argument("--start")
    ap.add_argument("--model", choices=SHAPE, default="tiny")
    ap.add_argument("--out", default="crews.onnx")
    ap.add_argument("--turns", type=int, default=12, help="times through the pictures")
    ap.add_argument("--minutes", type=float, default=1e9, help="stop after this long")
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--tune", action="store_true", help="gently, from a finished model: a tenth of the rate, batch-norms held still")
    ap.add_argument("--rate", type=float, default=1e-3)
    a = ap.parse_args()
    torch.manual_seed(0)
    np.random.seed(0)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    here = Path(a.data).parent
    data = [{**o, "file": str(here / o["file"])} for o in json.loads(Path(a.data).read_text()) if o["split"] == "train"]
    net = build(a.model, a.yolox, a.start).to(dev).train()
    if a.tune:
        a.rate /= 10
        for m in net.modules():
            if isinstance(m, torch.nn.BatchNorm2d):
                m.eval()
    slow = {k: v.detach().clone() for k, v in net.state_dict().items()}         # a running average of the weights scores better
    opt = torch.optim.AdamW(net.parameters(), a.rate, weight_decay=5e-4)
    ds = Data(data)
    total, step, t0 = a.turns * (len(ds) // a.batch), 0, time.time()
    for turn in range(a.turns):
        ds.turn, loss = turn, []
        for x, t in torch.utils.data.DataLoader(ds, a.batch, shuffle=True, drop_last=True, num_workers=2):
            part = max(step / total, (time.time() - t0) / 60 / a.minutes)
            if part >= 1:
                break
            for g in opt.param_groups:
                g["lr"] = a.rate * min(1, (step + 1) / 60) * (0.05 + 0.95 * (1 + np.cos(np.pi * part)) / 2)
            got = net(x.to(dev), t.to(dev))["total_loss"]
            opt.zero_grad()
            got.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 10)
            opt.step()
            keep = min(0.99, (step + 1) / (step + 20))
            with torch.no_grad():
                for k, v in net.state_dict().items():
                    slow[k].mul_(keep).add_(v, alpha=1 - keep) if v.is_floating_point() else slow[k].copy_(v)
            loss.append(got.item())
            step += 1
        if not loss:
            break
        print(f"turn {turn + 1}: loss {np.mean(loss):.2f}, {(time.time() - t0) / 60:.1f} min, {step} steps", flush=True)
    net.load_state_dict(slow)
    torch.save(net.cpu().state_dict(), Path(a.out).with_suffix(".pth"))
    export(net, a.out)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
