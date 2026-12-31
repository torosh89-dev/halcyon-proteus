"""Where a sighting is: bearing and range from a box in the camera's picture. Plain maths, no hardware, so it can be tested anywhere.

Boat axes: bearing in degrees, + is starboard (bow side). Range in metres from the lens.
"""
import math

SENSOR = (4056, 3040)          # IMX500 full picture, pixels
HFOV = 66.0                    # degrees across the full width (maker's figure, +/- 3)
FOCAL = SENSOR[0] / 2 / math.tan(math.radians(HFOV / 2))

# How tall each kind stands above the water, in metres, and how much that varies (as a fraction).
HEIGHT = {"boat": (1.0, 0.45), "person": (0.35, 0.5), "buoy": (0.6, 0.6), "log": (0.2, 0.6), "bird": (0.35, 0.4), "object": (0.4, 0.8),
          "debris": (0.2, 0.7), "rock": (0.5, 0.8), "post": (1.0, 0.6), "pier": (0.7, 0.6), "weir": (0.6, 0.9), "bridge": (4.5, 0.6), "hazard": (0.4, 0.8)}
WIDE = {"rock", "pier", "weir", "bridge", "log", "hazard"}     # kinds whose width is worth sending: some are a metre across, some span the river
PITCH_SD = 0.6                 # degrees the bow nods through a stroke
BEAM = 1.2                     # degrees either side of the lidar's line that count as on it: 0.25 of beam plus aiming error


def window(zoom, sensor=SENSOR):
    """The square of the picture the detector looks at. Higher zoom sees further but narrower."""
    side = int(min(sensor[0] / max(zoom, 1.0), sensor[1])) // 2 * 2
    return (sensor[0] - side) // 2, (sensor[1] - side) // 2, side, side


def half_view(win):
    return math.degrees(math.atan(win[2] / 2 / FOCAL))


def angles(x, y, win, pitch=0.0, yaw=0.0, roll=0.0):
    """Bearing, and angle below the horizon, of a point given as 0-1 across and down the window."""
    u = win[0] + x * win[2] - SENSOR[0] / 2
    v = win[1] + y * win[3] - SENSOR[1] / 2
    if roll:                                                  # starboard down: turn the picture back upright
        c, s = math.cos(math.radians(roll)), math.sin(math.radians(roll))
        u, v = u * c - v * s, u * s + v * c
    return math.degrees(math.atan(u / FOCAL)) + yaw, math.degrees(math.atan(v / math.hypot(FOCAL, u))) - pitch


def camera_range(box, kind, win, height, pitch=0.0, roll=0.0, nod=PITCH_SD, bob=0.0, net=320):
    """Range and its uncertainty from one box (x0, y0, x1, y1).

    Two weak clues are weighed together: how far its waterline is below the horizon, and how tall it looks.
    The bow nods, so the waterline is only any use close in.
    nod: how far out the pitch may be, in degrees. bob: how far the lens rises and falls in waves, in metres.
    net: how many pixels across the network's picture is.
    """
    cx = (box[0] + box[2]) / 2
    _, top = angles(cx, box[1], win, pitch, roll=roll)
    _, foot = angles(cx, box[3], win, pitch, roll=roll)
    px = 1.5 / net * 2 * half_view(win)                       # the detector places an edge to about 1.5 of its pixels
    size, spread = HEIGHT.get(kind, HEIGHT["object"])
    tall = max(foot - top, px)
    clues = [(size / math.tan(math.radians(tall)), math.hypot(spread, px / tall))]
    if foot > nod:
        clues.append((height / math.tan(math.radians(foot)), math.hypot(math.hypot(nod, px) / foot, bob / height)))
    w = [1 / f ** 2 for _, f in clues]
    r = math.exp(sum(k * math.log(c[0]) for k, c in zip(w, clues)) / sum(w))
    r = min(max(r, 1.0), 150.0)
    return r, max(0.3, r * min(1 / math.sqrt(sum(w)), 1.0))


def contacts(boxes, lidar, win, height, pitch=0.0, yaw=0.0, roll=0.0, nod=PITCH_SD, bob=0.0, net=320):
    """Sightings to send. boxes: [(x0, y0, x1, y1, kind, score)], 0-1 in the window. lidar: metres straight ahead, or None."""
    out, used = [], False
    for x0, y0, x1, y1, kind, score in boxes:
        left, right = angles(x0, y1, win, yaw=yaw, roll=roll)[0], angles(x1, y1, win, yaw=yaw, roll=roll)[0]
        r, sd = camera_range((x0, y0, x1, y1), kind, win, height, pitch, roll, nod, bob, net)
        beam = 0
        if lidar and left - BEAM <= 0 <= right + BEAM and abs(lidar - r) < max(3 * sd, 3) and not used:
            r, sd, beam, used = lidar, 0.4, 1, True
        out.append({"b": round((left + right) / 2, 2), "r": round(r, 2), "s": round(sd, 2), "k": kind, "p": round(float(score), 2), "l": beam})
        if kind in WIDE:
            out[-1]["w"] = round(max(r * math.radians(right - left) / 2, 0.2), 2)
    if lidar and not used:
        out.append({"b": 0.0, "r": round(lidar, 2), "s": 0.4, "k": "object", "p": 0.5, "l": 1})     # the lidar hit something the camera didn't name
    return out


class Steady:
    """Lets a lidar echo through only when several agree, so spray and the odd wave top don't count."""

    def __init__(self, need=4, of=8):
        self.need, self.last = need, [None] * of

    def add(self, r):
        self.last = self.last[1:] + [r]
        if r is None:
            return None
        near = [x for x in self.last if x is not None and abs(x - r) < 1.0 + 0.03 * r]
        return sorted(near)[len(near) // 2] if len(near) >= self.need else None
