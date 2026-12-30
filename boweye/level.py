"""Which way the pod is tilted, from a motion sensor, so waves can be taken out of the camera's ranges.

Axes: x ahead, y to port, z up. pitch + is bow up, roll + is starboard side down. Degrees throughout.
"""
import math
import threading
import time
from collections import deque


class Level:
    """Follows the gyro from moment to moment, and leans slowly on gravity so it can't drift.

    Slowly, because every stroke shoves the boat forward and gravity seems to swing with it.
    """

    def __init__(self, slow=0.05):
        self.slow, self.pitch, self.roll, self.bias = slow, None, 0.0, [0.0, 0.0]
        self.age, self.past, self.mean, self.var = 0.0, deque(maxlen=200), 0.0, 0.0

    @property
    def ready(self):
        return self.age > 60

    @property
    def sea(self):
        """How much the bow is nodding: the usual (rms) swing in pitch over the last 20 seconds or so."""
        return math.sqrt(self.var)

    def update(self, t, dt, gyro, acc):
        """gyro: degrees a second about x, y, z. acc: in any unit, pointing up at rest."""
        ax, ay, az = acc
        p, r = math.degrees(math.atan2(ax, math.hypot(ay, az))), math.degrees(math.atan2(ay, az))
        if self.pitch is None:
            self.pitch, self.roll = p, r
        self.age += dt
        w = min(max(4 / self.age, self.slow), 0.5)             # quick at first, to learn the gyro's own error, then slow
        rates, wrong = (-gyro[1], gyro[0]), (p - self.pitch, r - self.roll)
        self.bias = [b + w * w * e * dt for b, e in zip(self.bias, wrong)]
        self.pitch += (rates[0] + self.bias[0] + 2 * w * wrong[0]) * dt
        self.roll += (rates[1] + self.bias[1] + 2 * w * wrong[1]) * dt
        k = dt / 20
        self.mean += k * (self.pitch - self.mean)
        self.var += k * ((self.pitch - self.mean) ** 2 - self.var)
        self.past.append((t, self.pitch, self.roll))

    def at(self, t):
        """Pitch and roll when the picture was taken, or None if we don't know."""
        if not self.ready or not self.past or abs(self.past[-1][0] - t) > 0.5:
            return None
        _, p, r = min(self.past, key=lambda s: abs(s[0] - t))
        return p, r


class Motion(threading.Thread):
    """Reads the chip about 100 times a second."""

    def __init__(self):
        super().__init__(daemon=True)
        self.level, self.heard = Level(), 0.0

    @property
    def ok(self):
        return time.monotonic() - self.heard < 1

    def run(self):
        while True:
            try:
                chip, last = Chip(), None
                while True:
                    now, (gyro, acc) = time.clock_gettime(time.CLOCK_BOOTTIME), chip.read()      # the camera stamps its pictures with this clock
                    if last is not None and 0 < now - last < 0.5:
                        self.level.update(now, now - last, gyro, acc)
                    elif last is not None:
                        self.level = Level()                    # a gap: start again rather than guess
                    last, self.heard = now, time.monotonic()
                    time.sleep(0.01)
            except Exception as e:                              # a loose wire: keep trying, the camera still works
                print("motion sensor:", e, flush=True)
                self.level = Level()
                time.sleep(2)


class Chip:
    """ST LSM6DSOX on the computer's I2C pins, lying flat with its x arrow ahead."""

    def __init__(self, bus=1, addr=0x6A):
        from smbus2 import SMBus
        self.bus, self.addr = SMBus(bus), addr
        if self.bus.read_byte_data(addr, 0x0F) != 0x6C:
            raise OSError("no LSM6DSOX found")
        for reg, v in ((0x12, 0x44), (0x10, 0x48), (0x11, 0x40)):   # 104 readings a second, 4 g, 250 degrees a second
            self.bus.write_byte_data(addr, reg, v)

    def read(self):
        return decode(bytes(self.bus.read_i2c_block_data(self.addr, 0x22, 12)))


def decode(b):
    v = [int.from_bytes(b[i:i + 2], "little", signed=True) for i in range(0, 12, 2)]
    return [x * 0.00875 for x in v[:3]], [x * 0.000122 for x in v[3:]]
