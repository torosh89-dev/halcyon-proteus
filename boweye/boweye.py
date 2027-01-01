#!/usr/bin/env python3
"""The bow eye: watches ahead of the boat and tells Proteus what it sees, about ten times a second.

    python3 boweye.py                 run it (settings come from boweye.json beside this file)
    python3 boweye.py --fake          send a pretend log and boat, to test the link with no camera
    python3 boweye.py --level         print the pitch setting: point the boat at a clear horizon on flat water

It decides nothing. Proteus follows the sightings and gives the warnings.
"""
import argparse
import asyncio
import json
import math
import threading
import time
from pathlib import Path

from geometry import PITCH_SD, Steady, angles, contacts, half_view, window
from level import Motion
from tf03 import parse

HERE = Path(__file__).parent
CONFIG = {
    "port": 8765,
    "height": 0.32,            # metres from the water to the lens, with the rower aboard. Measure it.
    "pitch": 0.0,              # degrees the camera points above the horizon. See --level.
    "yaw": 0.0,                # degrees the camera points to starboard of straight ahead
    "zoom": 1.5,               # 1.5 sees 24 degrees each side; 2 sees 18, but further
    "score": 0.45,             # ignore anything the detector is less sure of than this. Or one for each kind: {"log": 0.3, "else": 0.45}
    "model": "/usr/share/imx500-models/imx500_network_ssd_mobilenetv2_fpnlite_320x320_pp.rpk",
    "labels": None,            # a text file, one label a line, for a model of your own
    "boxes": None,             # how the model writes a box, if it doesn't say: "xy-pixels" for one exported by Ultralytics
    "motion": True,            # false if you left out the motion sensor. Then use it on flat water only
    "ahead": 3.5,              # metres from the middle of the boat to the lens: how much the bow lifts in waves
    "lidar": None,   # "/dev/serial0" if you fit one
}
# The model above is the ready-made one. It knows boats, people and birds, and has NO label for logs, rocks or weirs. model/README.md says how
# to turn our own model into network.rpk. Once that file is there these settings are used, unless boweye.json names another model.
OWN = {
    "model": str(HERE / "model" / "network.rpk"),
    "labels": str(HERE / "model" / "labels.txt"),
    "boxes": "xy-pixels",
    "score": {"boat": 0.15, "person": 0.15, "bird": 0.25, "else": 0.1},     # low because the app waits for four sightings before it warns
}
KIND = {k: k for k in ("log", "debris", "buoy", "boat", "person", "bird", "rock", "pier", "weir", "bridge", "post", "hazard")} | {"surfboard": "object"}


class Lidar(threading.Thread):
    def __init__(self, port):
        super().__init__(daemon=True)
        self.port, self.r, self.t, self.heard = port, None, 0.0, 0.0

    @property
    def now(self):
        return self.r if time.monotonic() - self.t < 0.3 else None

    @property
    def ok(self):
        """Frames are arriving. "No echo" frames count: a loose plug sends nothing at all."""
        return time.monotonic() - self.heard < 1

    def run(self):
        import serial
        while True:
            try:
                with serial.Serial(self.port, 115200, timeout=0.2) as s:
                    buf, steady = bytearray(), Steady()
                    while True:
                        buf += s.read(max(9, s.in_waiting))
                        for r, _ in parse(buf):
                            self.heard = time.monotonic()
                            got = steady.add(r)
                            if got is not None:
                                self.r, self.t = got, time.monotonic()
            except Exception as e:                            # a loose plug: keep trying, the camera still works
                print("lidar:", e, flush=True)
                time.sleep(2)


class Eye:
    """The AI Camera. The network runs inside the camera, so the little computer only reads the answers."""

    def __init__(self, cfg):
        from picamera2 import Picamera2
        from picamera2.devices import IMX500
        self.cfg, self.imx = cfg, IMX500(cfg["model"])
        ni = self.imx.network_intrinsics
        names = Path(cfg["labels"]).read_text().splitlines() if cfg["labels"] else list(getattr(ni, "labels", None) or [])
        if not cfg["labels"] and getattr(ni, "ignore_dash_labels", False):
            names = [n for n in names if n and n != "-"]
        if not names:
            raise SystemExit("This model carries no labels. Set \"labels\" in boweye.json.")
        self.names = [n.strip().lower() for n in names]
        self.pixels = bool(getattr(ni, "bbox_normalization", False)) if not cfg["boxes"] else "pixels" in cfg["boxes"]
        self.xy = getattr(ni, "bbox_order", "yx") == "xy" if not cfg["boxes"] else cfg["boxes"].startswith("xy")
        self.size = self.imx.get_input_size()
        self.win = window(cfg["zoom"])
        self.cam = Picamera2(self.imx.camera_num)
        self.cam.configure(self.cam.create_preview_configuration({"size": (640, 480)}, controls={"FrameRate": 15}, buffer_count=8))
        self.imx.show_network_fw_progress_bar()
        self.cam.start(show_preview=False)
        self.imx.set_inference_roi_abs(self.win)

    def look(self, motion=None):
        """One frame: (boxes, why it can't see or None, how it was tilted). boxes is None if the network gave no answer for it."""
        req = self.cam.capture_request()
        try:
            meta, small = req.get_metadata(), req.make_array("main")[::8, ::8, :3].mean(axis=2)
        finally:
            req.release()
        why = "dark" if small.mean() < 12 else "glare" if small.mean() > 243 else "covered" if small.std() < 4 else None
        at = motion.level.at(meta["SensorTimestamp"] / 1e9) if motion and motion.ok else None
        tilt = lean(self.cfg, at, motion.level.sea if at else 0)
        got = self.imx.get_outputs(meta, add_batch=True)
        if got is None:
            return None, why, tilt
        boxes, scores, classes = got[0][0], got[1][0], got[2][0]
        out = []
        for box, p, c in zip(boxes, scores, classes):
            kind = KIND.get(self.names[int(c)]) if int(c) < len(self.names) else None
            if not kind or p < enough(self.cfg["score"], kind):
                continue                                       # the stock model also sees "kites" and "aeroplanes"
            x0, y0, x1, y1 = corners(box, self.size, self.pixels, self.xy)
            foot = angles((x0 + x1) / 2, y1, self.win, tilt["pitch"], roll=tilt["roll"])[1]
            if foot > -1.5:                                    # its foot is well above the horizon: on the bank or in the sky
                out.append((x0, y0, x1, y1, kind, p))
        return single(out), why, tilt


def settings(said, own=OWN):
    """All the settings, given what boweye.json said."""
    return {**CONFIG, **(own if "model" not in said and Path(own["model"]).exists() else {}), **said}


def single(boxes, same=0.5):
    """One box for each thing. The network can draw several round one thing, under different names: keep the surest of those that mostly overlap."""
    def overlap(a, b):
        w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
        both = max(w, 0) * max(h, 0)
        return both / max((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - both, 1e-9)
    keep = []
    for b in sorted(boxes, key=lambda b: -b[5]):
        if all(overlap(b, k) < same for k in keep):
            keep.append(b)
    return keep


def enough(score, kind):
    """How sure the detector must be of this kind before we pass it on."""
    return score.get(kind, score.get("else", 0.45)) if isinstance(score, dict) else score


def corners(box, size, pixels, xy):
    """A box as (left, top, right, bottom), 0-1 in the window, whichever way the model writes it. size: the network's (width, height)."""
    a = [float(v) for v in box]
    x0, y0, x1, y1 = a if xy else (a[1], a[0], a[3], a[2])
    w, h = size if pixels else (1, 1)
    return tuple(min(max(v, 0.0), 1.0) for v in (x0 / w, y0 / h, x1 / w, y1 / h))


def lean(cfg, at, sea):
    """What contacts() needs to know about the boat's tilt. at: the sensor's (pitch, roll), or None."""
    if at is None:
        return {"pitch": cfg["pitch"], "roll": 0.0}
    return {"pitch": cfg["pitch"] + at[0], "roll": at[1], "nod": max(PITCH_SD, 0.25 * sea), "bob": cfg["ahead"] * 0.6 * math.radians(sea)}


def fake(t):
    """A log dead ahead and a boat off to starboard, coming closer."""
    return [{"b": 0.0, "r": round(45 - t * 4 % 44, 1), "s": 0.4, "k": "log", "p": 0.8, "l": 1}, {"b": 12.0, "r": round(65 - t * 4 % 60, 1), "s": 5.0, "k": "boat", "p": 0.7, "l": 0}]


class Hub:
    def __init__(self):
        self.on = set()

    async def join(self, ws):
        self.on.add(ws)
        try:
            await ws.wait_closed()
        finally:
            self.on.discard(ws)

    async def send(self, msg):
        import websockets
        websockets.broadcast(self.on, json.dumps(msg, separators=(",", ":")))


async def serve(cfg, pretend):
    import websockets
    hub, t0, win = Hub(), time.monotonic(), window(cfg["zoom"])
    eye = None if pretend else Eye(cfg)
    lidar = None
    if cfg["lidar"] and not pretend:
        lidar = Lidar(cfg["lidar"])
        lidar.start()
    motion = None
    if cfg["motion"] and not pretend:
        motion = Motion()
        motion.start()
    async with websockets.serve(hub.join, "0.0.0.0", cfg["port"], ping_interval=5, ping_timeout=5):
        print("bow eye ready on port", cfg["port"], flush=True)
        blind = seen = time.monotonic()
        while True:
            now = time.monotonic()
            msg = {"v": 1, "src": "bow", "t": round(now - t0, 2), "fov": round(half_view(win), 1), "ok": True, "why": None, "c": [], "lidar": (lidar.ok or now - t0 < 5) if lidar else None,
                   "level": (motion.ok or now - t0 < 5) if motion else None, "sea": round(motion.level.sea, 1) if motion and motion.level.ready else None}
            if pretend:
                msg["c"] = fake(now - t0)
                await asyncio.sleep(0.1)
            else:
                boxes, why, tilt = await asyncio.wait_for(asyncio.to_thread(eye.look, motion), 5)      # a stuck camera stops us; systemd starts us again
                if boxes is None:
                    if now - seen > 2:
                        msg.update(ok=False, why="no answer from the camera")
                        await hub.send(msg)
                    continue
                seen = now
                blind = blind if why else now
                if now - blind > 1:
                    msg.update(ok=False, why=why)
                else:
                    msg["c"] = contacts(boxes, lidar.now if lidar else None, win, cfg["height"], yaw=cfg["yaw"], net=eye.size[0], **tilt)
            await hub.send(msg)


def level(cfg):
    """Finds the strongest straight edge across the picture and takes it as the horizon."""
    import numpy as np
    eye, found, motion = Eye(cfg), [], Motion() if cfg["motion"] else None
    if motion:
        motion.start()
        print("Hold the boat still for 70 seconds while the motion sensor settles", flush=True)
        time.sleep(70)
        if not motion.ok:
            raise SystemExit("The motion sensor isn't answering. Check its wires, or set \"motion\" to false.")
    for _ in range(60):
        g = eye.cam.capture_array("main")[:, :, :3].mean(axis=2)
        step = np.abs(np.diff(np.median(g, axis=1)))[40:-40]
        v = (int(step.argmax()) + 40.5) / g.shape[0]
        found.append(math.degrees(math.atan((v - 0.5) * 2 * math.tan(math.radians(52.3 / 2)))) - (motion.level.pitch if motion else 0))
    a = float(np.median(found))
    print(f'Horizon steady to {np.std(found):.1f} degrees. Put this in boweye.json:  "pitch": {a:.1f}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fake", action="store_true")
    ap.add_argument("--level", action="store_true")
    a, f = ap.parse_args(), HERE / "boweye.json"
    cfg = settings(json.loads(f.read_text()) if f.exists() else {})
    if a.level:
        return level(cfg)
    asyncio.run(serve(cfg, a.fake))


if __name__ == "__main__":
    main()
