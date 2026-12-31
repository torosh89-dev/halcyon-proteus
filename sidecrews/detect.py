"""Finds boats in a picture with YOLOX (Apache 2.0), run by ONNX Runtime. Works on any computer; a Raspberry Pi 5 is what it's for."""
from pathlib import Path

import cv2
import numpy as np

BOAT = 8                       # "boat" in the 80 COCO classes the ready-made model knows


class Boats:
    def __init__(self, model, score=0.25, overlap=0.5, threads=3, label=BOAT):
        import onnxruntime as ort
        if not Path(model).exists():
            raise SystemExit(f"No model at {model}. Make one with train_detector.py, or copy crews.onnx here.")
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = threads
        self.net = ort.InferenceSession(str(model), opt, providers=["CPUExecutionProvider"])
        i = self.net.get_inputs()[0]
        self.name, (self.h, self.w), self.score, self.overlap, self.label = i.name, i.shape[2:], score, overlap, label
        grid = [np.stack(np.meshgrid(np.arange(self.w // s), np.arange(self.h // s)), -1).reshape(-1, 2) for s in (8, 16, 32)]
        self.grid = np.concatenate(grid)
        self.step = np.concatenate([np.full((len(g), 1), s) for g, s in zip(grid, (8, 16, 32))])

    def __call__(self, img):
        """img: BGR picture. Returns [(x0, y0, x1, y1, score)] in its own pixels, surest first."""
        k = min(self.w / img.shape[1], self.h / img.shape[0])
        small = cv2.resize(img, (round(img.shape[1] * k), round(img.shape[0] * k)))
        pad = np.full((self.h, self.w, 3), 114, np.uint8)
        pad[:small.shape[0], :small.shape[1]] = small
        o = self.net.run(None, {self.name: pad.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        p = o[:, 4] * (o[:, 5 + self.label] if o.shape[1] > 6 else o[:, 5])
        keep = p > self.score
        if not keep.any():
            return []
        mid, size, p = (o[keep, :2] + self.grid[keep]) * self.step[keep], np.exp(o[keep, 2:4]) * self.step[keep], p[keep]
        a = (mid - size / 2) / k
        size = size / k
        pick = cv2.dnn.NMSBoxes(np.hstack([a, size]).tolist(), p.tolist(), self.score, self.overlap)
        H, W = img.shape[:2]
        return [(max(0.0, float(a[i, 0])), max(0.0, float(a[i, 1])), min(float(W), float(a[i, 0] + size[i, 0])), min(float(H), float(a[i, 1] + size[i, 1])), float(p[i])) for i in np.array(pick).ravel()]
