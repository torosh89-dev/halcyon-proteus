#!/usr/bin/env python3
"""The side crews program: finds the boats either side of us and tells Proteus where they are.

    python3 sidecrews.py                                        run it on Proteus (settings come from sidecrews.json beside this file)
    python3 sidecrews.py --fake                                 send pretend crews, to test the link with no cameras
    python3 sidecrews.py --aim bow                              save a picture with angles drawn on it, to set the aim
    python3 sidecrews.py --video race.mp4 --side bow            read a film instead, and write race.jsonl for training
                         [--show out.mp4]                       and a copy of the film with what it saw drawn on it

It decides nothing. js/sides.js works out who is ahead and who is gaining, and Hal says so.
No pictures are kept or sent, only angles.
"""
import argparse
import asyncio
import json
import math
import time
from pathlib import Path

from angles import Lens, sightings

HERE = Path(__file__).parent
CONFIG = {
    "port": 8766,
    "model": "crews.onnx",
    "score": 0.3,              # ignore anything the finder is less sure of than this
    "threads": 3,              # processor cores to use, of the Pi 5's four. The app and the main camera need the rest
    "size": [1296, 972],       # picture taken from each camera
    "hfov": 120.0,             # degrees the lens sees across. Check it with --aim: it matters
    "lens": "fisheye",
    "aim": {"bow": 0.0, "stroke": 0.0},       # degrees each camera points towards the bow from straight out
    "roll": {"bow": 0.0, "stroke": 0.0},
    "camera": {"bow": 1, "stroke": 1},        # which of the Pi's two camera sockets each is on
    "switch": None,            # the pin that picks the side when both share a socket, for example 17: low is bow side, high is stroke side
    "settle": 0.06,            # seconds to wait after switching
}


def blind(img):
    """Why the camera can't see, or None."""
    small = img[::16, ::16].mean(axis=2)
    return "dark" if small.mean() < 12 else "glare" if small.mean() > 243 else "covered" if small.std() < 4 else None


def look(img, net, lens, side):
    why = blind(img)
    return {"v": 1, "side": side, "ok": not why, "why": why, "c": [] if why else sightings(net(img), lens, side)}


def lens_for(cfg, side, size):
    return Lens(size, cfg["hfov"], cfg["lens"], cfg["aim"][side], cfg["roll"][side])


class Cameras:
    """Both side cameras. They're on different sockets, or share one through a switch board."""

    def __init__(self, cfg):
        from picamera2 import Picamera2
        self.cfg, self.cams, self.pin, self.side = cfg, {}, None, None
        if cfg["switch"] is not None:
            from gpiozero import DigitalOutputDevice
            self.pin = DigitalOutputDevice(cfg["switch"])
        elif cfg["camera"]["bow"] == cfg["camera"]["stroke"]:
            raise SystemExit('Both cameras are on one socket. Set "switch" in sidecrews.json, or put them on different sockets.')
        for n in set(cfg["camera"].values()):
            cam = Picamera2(n)
            cam.configure(cam.create_video_configuration({"size": tuple(cfg["size"]), "format": "RGB888"}, buffer_count=3))     # RGB888 arrives as BGR, which is what the finder wants
            cam.start()
            self.cams[n] = cam

    def shot(self, side):
        cam = self.cams[self.cfg["camera"][side]]
        if self.pin and side != self.side:
            self.pin.value = side == "stroke"
            time.sleep(self.cfg["settle"])
            cam.capture_metadata()                              # throw away a frame that may be half one side, half the other
            self.side = side
        return cam.capture_array("main")


def fake(t):
    """A crew on bow side gaining from behind, and one on stroke side dropping back."""
    out = []
    for side, y in (("bow", -8 + t * 0.35 % 16), ("stroke", 6 - t * 0.25 % 14)):
        a, b = (math.degrees(math.atan((y + e) / 12.5)) for e in (-4.1, 4.1))
        out.append({"v": 1, "side": side, "ok": True, "why": None, "c": [{"a": round(a, 1), "b": round(b, 1), "ca": int(a < -59), "cb": int(b > 59), "p": 0.8}]})
    return out


async def serve(cfg, pretend):
    import websockets
    on, t0, turn = set(), time.monotonic(), 0
    net = cams = None
    if not pretend:
        from detect import Boats
        net, cams = Boats(HERE / cfg["model"], cfg["score"], threads=cfg["threads"]), Cameras(cfg)
        lens = {s: lens_for(cfg, s, cfg["size"]) for s in ("bow", "stroke")}

    async def join(ws):
        on.add(ws)
        try:
            await ws.wait_closed()
        finally:
            on.discard(ws)

    async with websockets.serve(join, "127.0.0.1", cfg["port"], ping_interval=5, ping_timeout=5):       # only the app on this unit can listen
        print("side crews ready on port", cfg["port"], flush=True)
        while True:
            t = round(time.monotonic() - t0, 2)
            if pretend:
                out = fake(t)
                await asyncio.sleep(0.2)
            else:
                side = ("bow", "stroke")[turn % 2]
                turn += 1
                out = [await asyncio.wait_for(asyncio.to_thread(lambda: look(cams.shot(side), net, lens[side], side)), 5)]      # a stuck camera stops us; systemd starts us again
            for m in out:
                websockets.broadcast(on, json.dumps({**m, "t": t}, separators=(",", ":")))


def film(cfg, path, side, show, rate):
    """Reads a film. Writes one sighting message a line, the same as Proteus would have sent."""
    import cv2
    from detect import Boats
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise SystemExit(f"Can't open {path}")
    fps, size = cap.get(cv2.CAP_PROP_FPS) or 30, (int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)))
    net, lens, step = Boats(HERE / cfg["model"], cfg["score"], threads=cfg["threads"]), lens_for(cfg, side, size), max(1, round(fps / rate))
    out, n, seen = Path(path).with_suffix(".jsonl"), 0, 0
    draw = cv2.VideoWriter(show, cv2.VideoWriter_fourcc(*"mp4v"), fps / step, size) if show else None
    with out.open("w") as f:
        while cap.grab():
            if n % step == 0:
                img = cap.retrieve()[1]
                m = look(img, net, lens, side)
                seen += bool(m["c"])
                f.write(json.dumps({**m, "t": round(n / fps, 2)}, separators=(",", ":")) + "\n")
                if draw:
                    for x0, y0, x1, y1, p in net(img):
                        cv2.rectangle(img, (int(x0), int(y0)), (int(x1), int(y1)), (40, 60, 220), 3)
                    draw.write(img)
            n += 1
    if draw:
        draw.release()
    looked = -(-n // step)
    print(f"{out}: looked {looked} times, saw a boat in {seen} ({seen / max(looked, 1):.0%})")


def grid(cfg, side):
    """A picture with a line every 10 degrees. Put a mark straight out to the side, and read off where it is."""
    import cv2
    img = Cameras(cfg).shot(side).copy()
    h, w = img.shape[:2]
    lens = Lens((w, h), cfg["hfov"], cfg["lens"])
    for d in range(-50, 51, 10):
        x = min(range(w), key=lambda x: abs(lens.along(x, h / 2, side) - d))
        cv2.line(img, (x, 0), (x, h), (0, 220, 255), 3 if d == 0 else 1)
        cv2.putText(img, str(d), (x + 6, 40), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 220, 255), 2)
    cv2.imwrite(f"aim-{side}.jpg", img)
    print(f"Saved aim-{side}.jpg. If your mark, straight out to the side, sits on the line marked 3, set this side's aim to -3.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fake", action="store_true")
    ap.add_argument("--aim", choices=("bow", "stroke"))
    ap.add_argument("--video")
    ap.add_argument("--side", choices=("bow", "stroke"))
    ap.add_argument("--show")
    ap.add_argument("--rate", type=float, default=4, help="looks a second at a film. Proteus is expected to manage a few on each side")
    ap.add_argument("--hfov", type=float, help="degrees the film's lens saw across, if not the one in the settings")
    ap.add_argument("--lens", choices=("fisheye", "flat"))
    a, f = ap.parse_args(), HERE / "sidecrews.json"
    cfg = {**CONFIG, **(json.loads(f.read_text()) if f.exists() else {})}
    cfg.update({k: v for k, v in (("hfov", a.hfov), ("lens", a.lens)) if v})
    if a.video:
        if not a.side:
            ap.error("--video needs --side bow or --side stroke")
        return film(cfg, a.video, a.side, a.show, a.rate)
    if a.aim:
        return grid(cfg, a.aim)
    asyncio.run(serve(cfg, a.fake))


if __name__ == "__main__":
    main()
