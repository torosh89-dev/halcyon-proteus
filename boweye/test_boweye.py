"""python3 -m unittest discover -s boweye"""
import math
import unittest

from geometry import SENSOR, FOCAL, Steady, angles, camera_range, contacts, half_view, window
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


if __name__ == "__main__":
    unittest.main()
