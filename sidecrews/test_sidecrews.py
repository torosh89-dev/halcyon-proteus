import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from angles import Lens, sightings
from sidecrews import CONFIG, blind, fake, lens_for, look

W, H = 1296, 972


def pixel(lens, right, down=0.0):
    """Where a point lands in the picture: the lens worked backwards."""
    d = np.array([math.sin(math.radians(right)) * math.cos(math.radians(down)), math.sin(math.radians(down)), math.cos(math.radians(right)) * math.cos(math.radians(down))])
    off, r = math.acos(d[2]), math.hypot(d[0], d[1])
    k = lens.f * (off if lens.kind == "fisheye" else math.tan(off)) / max(r, 1e-9)
    return W / 2 + k * d[0], H / 2 + k * d[1]


def test_lens_there_and_back():
    for kind in ("fisheye", "flat"):
        lens = Lens((W, H), 120, kind)
        for right in (-55, -20, 0, 33, 58):
            for down in (-3, 0, 6):
                a, b = lens.ray(*pixel(lens, right, down))
                assert abs(a - right) < 1e-6 and abs(b - down) < 1e-6
        assert abs(lens.ray(W, H / 2)[0] - 60) < 1e-6


def test_bow_is_the_right_way_round():
    lens = Lens((W, H))
    assert lens.along(100, H / 2, "bow") > 0 > lens.along(W - 100, H / 2, "bow")
    assert lens.along(100, H / 2, "stroke") < 0 < lens.along(W - 100, H / 2, "stroke")


def test_aim_moves_everything_one_way():
    cfg = {**CONFIG, "aim": {"bow": 4.0, "stroke": 0.0}}
    assert lens_for(cfg, "bow", (W, H)).along(W / 2, H / 2, "bow") == 4.0


def test_a_boat_comes_out_where_it_is():
    lens = Lens((W, H))
    for side in ("bow", "stroke"):
        for gap in (-6, 0, 5):
            ends = [math.degrees(math.atan((gap + e) / 12.5)) for e in (-4.1, 4.1)]
            xy = [pixel(lens, -a if side == "bow" else a, 3) for a in ends]
            box = (min(p[0] for p in xy), H / 2 - 5, max(p[0] for p in xy), max(p[1] for p in xy), 0.9)
            c = sightings([box], lens, side)[0]
            assert abs(c["a"] - ends[0]) < 0.6 and abs(c["b"] - ends[1]) < 0.6 and not c["ca"] and not c["cb"]


def test_cut_off_and_on_the_bank():
    lens = Lens((W, H))
    c = sightings([(0, 480, 300, 540, 0.9)], lens, "bow")[0]
    assert c["cb"] == 1 and c["ca"] == 0                      # the left of the picture is towards our bow
    assert sightings([(500, 100, 800, 300, 0.9)], lens, "bow") == []


def test_says_when_it_cannot_see():
    assert blind(np.zeros((H, W, 3), np.uint8)) == "dark"
    assert blind(np.full((H, W, 3), 255, np.uint8)) == "glare"
    assert blind(np.full((H, W, 3), 120, np.uint8)) == "covered"
    m = look(np.zeros((H, W, 3), np.uint8), None, None, "bow")
    assert m["ok"] is False and m["c"] == []


def test_messages_are_plain_json():
    for t in (0, 10, 33.3):
        for m in fake(t):
            assert json.loads(json.dumps(m)) == m and m["c"][0]["a"] < m["c"][0]["b"]
