"""python3 -m unittest discover -s boweye"""
import math
import unittest

from geometry import HEIGHT, SENSOR, FOCAL, Steady, angles, camera_range, contacts, half_view, window
from level import Level, decode
from tf03 import parse


def frame(cm, strength=500):
    b = [0x59, 0x59, cm & 255, cm >> 8, strength & 255, strength >> 8, 0, 0]
    return bytes(b + [sum(b) & 255])


def seen(r, tall, height, win, wide=1.0, x=0.0):
    """The box a thing would make in the picture."""
    def at(X, down):
        return (SENSOR[0] / 2 + FOCAL * X / r - win[0]) / win[2], (SENSOR[1] / 2 + FOCAL * down / r - win[1]) / win[3]
    (x0, y0), (x1, y1) = at(x - wide / 2, height - tall), at(x + wide / 2, height)
    return x0, y0, x1, y1


class Geometry(unittest.TestCase):
    def test_edges_of_view(self):
        w = window(1.5)
        self.assertEqual(w[2], w[3])
        self.assertAlmostEqual(angles(1, .5, w)[0], half_view(w), 3)
        self.assertAlmostEqual(angles(0, .5, w)[0], -half_view(w), 3)
        self.assertLessEqual(window(1.0)[3], SENSOR[1])

    def test_starboard_is_positive(self):
        self.assertGreater(angles(.8, .5, window(1.5))[0], 0)

    def test_range_comes_back(self):
        w = window(1.5)
        for r in (5, 10, 20, 40):
            for kind, tall in (("boat", 1.0), ("log", .2)):
                got, sd = camera_range(seen(r, tall, .32, w), kind, w, .32)
                self.assertLess(abs(got - r), max(2 * sd, .5), (kind, r, got, sd))

    def test_far_things_are_less_certain(self):
        w = window(1.5)
        a, b = (camera_range(seen(r, 1, .32, w), "boat", w, .32)[1] for r in (6, 40))
        self.assertGreater(b, 3 * a)

    def test_pitch_is_taken_out(self):
        w, r = window(1.5), 8
        x0, y0, x1, y1 = seen(r, 1, .32, w)
        down = FOCAL * math.tan(math.radians(3)) / w[3]          # camera tipped up 3 degrees: everything sits lower
        self.assertLess(abs(camera_range((x0, y0 + down, x1, y1 + down), "boat", w, .32, 3)[0] - r), 1.5)

    def test_lidar_replaces_the_guess_dead_ahead_only(self):
        w = window(1.5)
        ahead, side = (*seen(20, .2, .32, w, 2), "log", .8), (*seen(20, 1, .32, w, 2, 6), "boat", .8)
        c = contacts([side, ahead], 19.5, w, .32)
        self.assertEqual([k["l"] for k in c], [0, 1])
        self.assertEqual(c[1]["r"], 19.5)

    def test_width_is_sent_for_things_that_vary(self):
        w = window(1.5)
        c = contacts([(*seen(20, .7, .32, w, 12), "pier", .8), (*seen(20, .6, .32, w, 1), "buoy", .8)], None, w, .32, net=640)
        self.assertLess(abs(c[0]["w"] - 6), 3)
        self.assertNotIn("w", c[1])

    def test_boxes_from_either_kind_of_model(self):
        from boweye import corners
        self.assertEqual(corners([64, 128, 320, 640], (640, 640), True, True), (.1, .2, .5, 1.0))
        self.assertEqual(corners([.2, .1, 1.3, .5], (320, 320), False, False), (.1, .2, .5, 1.0))

    def test_one_score_or_one_for_each_kind(self):
        from boweye import enough
        self.assertEqual(enough(.45, "log"), .45)
        each = {"log": .3, "else": .5}
        self.assertEqual([enough(each, k) for k in ("log", "boat")], [.3, .5])
        self.assertEqual(enough({"log": .3}, "boat"), .45)

    def test_one_box_for_each_thing(self):
        from boweye import single
        buoy, again, cox, boat = (.4, .4, .5, .5, "buoy", .5), (.4, .41, .5, .51, "boat", .3), (.62, .5, .66, .6, "person", .6), (.5, .5, .9, .6, "boat", .8)
        self.assertEqual(single([buoy, again, cox, boat]), [boat, cox, buoy])      # the same buoy under two names is one thing; a person in a boat is two

    def test_our_model_is_used_once_it_is_there(self):
        from boweye import CONFIG, OWN, enough, settings
        here = {**OWN, "model": __file__}
        self.assertEqual(settings({}, {**OWN, "model": "/no/such/file"}), CONFIG)
        self.assertEqual(settings({"height": .4}, here), {**CONFIG, **here, "height": .4})
        self.assertEqual(settings({"model": "mine.rpk"}, here), {**CONFIG, "model": "mine.rpk"})
        from pathlib import Path
        kinds = (Path(__file__).parent / "model" / "labels.txt").read_text().split()
        from boweye import KIND
        self.assertTrue(len(kinds) == 12 and all(KIND.get(k) == k and 0 < enough(OWN["score"], k) < 1 for k in kinds))

    def test_every_label_has_a_height(self):
        from boweye import KIND
        self.assertLessEqual(set(KIND.values()), set(HEIGHT))

    def test_lidar_alone_still_counts(self):
        c = contacts([], 14.0, window(1.5), .32)
        self.assertEqual((c[0]["k"], c[0]["r"], c[0]["b"]), ("object", 14.0, 0.0))
        self.assertEqual(contacts([], None, window(1.5), .32), [])


class Lidar(unittest.TestCase):
    def test_frames(self):
        buf = bytearray(b"\x00\x59" + frame(1234) + b"\x59\x59\x01\x02\x03\x04\x05\x06\x07" + frame(18000) + frame(500)[:5])
        self.assertEqual(parse(buf), [(12.34, 500), (None, 500)])
        buf += frame(500)[5:]
        self.assertEqual(parse(buf), [(5.0, 500)])

    def test_spray_is_ignored(self):
        s = Steady()
        self.assertTrue(all(s.add(r) is None for r in (3, None, 9, None, None, 1.5, None, 6, None, 14)))
        s = Steady()
        self.assertAlmostEqual([s.add(r) for r in (20, 19.9, None, 19.8, 19.7)][-1], 19.8, delta=.15)


def ride(swing, every, bias=0.5, secs=150, stroke=2.5):
    """A boat pitching in waves while each stroke shoves it. Returns the filter and its worst error over the last 20 seconds."""
    lv, worst, dt = Level(), 0, .01

    def pitch(t):
        return swing * math.sin(2 * math.pi * t / every)
    for n in range(1, round(secs / dt)):
        t, p = n * dt, math.radians(pitch(n * dt))
        lv.update(t, dt, [bias, -(pitch(t) - pitch(t - dt)) / dt + bias, 0], [9.81 * math.sin(p) + stroke * math.sin(2 * math.pi * t / 2.2), 0, 9.81 * math.cos(p)])
        if t > secs - 20:
            worst = max(worst, abs(lv.pitch - pitch(t)))
    return lv, worst


class Waves(unittest.TestCase):
    def test_follows_the_bow_through_strokes_and_waves(self):
        for swing, every in ((0, 4), (4, 4), (6, 6)):
            lv, worst = ride(swing, every)
            self.assertLess(worst, 1.2, (swing, every))
            self.assertAlmostEqual(lv.sea, swing / math.sqrt(2), delta=.5)
            self.assertLess(abs(lv.roll), 1)

    def test_says_nothing_until_settled(self):
        self.assertIsNone(ride(4, 4, secs=30)[0].at(29.9))
        lv = ride(4, 4)[0]
        self.assertIsNotNone(lv.at(149.9))
        self.assertIsNone(lv.at(155))

    def test_roll_is_taken_out(self):
        w, r = window(1.5), math.radians(6)
        u, v = FOCAL * math.tan(math.radians(15)), 60.0             # off to starboard, through a camera with its starboard side down
        x = (u * math.cos(r) + v * math.sin(r) + SENSOR[0] / 2 - w[0]) / w[2]
        y = (-u * math.sin(r) + v * math.cos(r) + SENSOR[1] / 2 - w[1]) / w[3]
        for a, b in zip(angles(x, y, w, roll=6), angles((u + SENSOR[0] / 2 - w[0]) / w[2], (v + SENSOR[1] / 2 - w[1]) / w[3], w)):
            self.assertAlmostEqual(a, b, 6)

    def test_chip_numbers(self):
        g, a = decode(bytes([0, 0, 0xe8, 3, 0x18, 0xfc, 0, 0, 0, 0, 0x04, 0x20]))
        self.assertEqual([round(x, 2) for x in g], [0, 8.75, -8.75])
        self.assertAlmostEqual(a[2], 1.0, 2)


if __name__ == "__main__":
    unittest.main()
