"""Turns a boat's box in a side camera's picture into angles along the course. Plain maths, no hardware, so it can be tested anywhere.

An angle of 0 is straight out to the side. + is towards our bow, - towards our stern.
"""
import math

EDGE = 0.012                   # a box this close to the side of the picture (as a share of its width) is cut off by it


class Lens:
    """hfov: degrees seen across the picture. kind: "fisheye" (most 120 degree lenses) or "flat" (straight lines stay straight).
    aim: degrees the camera points towards the bow from straight out. roll: degrees the picture is turned clockwise.
    """

    def __init__(self, size, hfov=120.0, kind="fisheye", aim=0.0, roll=0.0):
        self.w, self.h = size
        half = math.radians(hfov / 2)
        self.kind, self.aim, self.roll = kind, aim, math.radians(roll)
        self.f = self.w / 2 / (half if kind == "fisheye" else math.tan(half))

    def ray(self, x, y):
        """Degrees right of, and below, the way the camera points."""
        u, v = x - self.w / 2, y - self.h / 2
        c, s = math.cos(self.roll), math.sin(self.roll)
        u, v = u * c + v * s, -u * s + v * c
        r = math.hypot(u, v)
        if r < 1e-6:
            return 0.0, 0.0
        off = r / self.f if self.kind == "fisheye" else math.atan(r / self.f)
        x, y, z = math.sin(off) * u / r, math.sin(off) * v / r, math.cos(off)
        return math.degrees(math.atan2(x, z)), math.degrees(math.asin(max(-1.0, min(1.0, y))))

    def along(self, x, y, side):
        """Looking out to bow side (starboard) our bow is to the left of the picture. To stroke side it's to the right."""
        a = self.ray(x, y)[0]
        return (-a if side == "bow" else a) + self.aim


def sightings(boxes, lens, side):
    """What to send. boxes: [(x0, y0, x1, y1, score)] in pixels."""
    out, edge = [], EDGE * lens.w
    for x0, y0, x1, y1, p in boxes:
        low = y0 + 0.75 * (y1 - y0)                             # the ends of the hull are low in the box
        if lens.ray((x0 + x1) / 2, y1)[1] < -4:
            continue                                            # its foot is well above the horizon: on the bank
        ends = sorted([(lens.along(x0, low, side), int(x0 < edge)), (lens.along(x1, low, side), int(x1 > lens.w - edge))])
        out.append({"a": round(ends[0][0], 1), "b": round(ends[1][0], 1), "ca": ends[0][1], "cb": ends[1][1], "p": round(p, 2)})
    return out
