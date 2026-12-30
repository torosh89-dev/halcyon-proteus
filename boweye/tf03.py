"""Reads the Benewake TF03 lidar: 9-byte frames, 100 a second at 115200 baud."""


def parse(buf):
    """Takes a bytearray, removes whole frames from it, and returns [(metres or None, strength)]."""
    out = []
    while len(buf) >= 9:
        if buf[0] != 0x59 or buf[1] != 0x59 or sum(buf[:8]) & 0xFF != buf[8]:
            del buf[0]
            continue
        cm, strength = buf[2] | buf[3] << 8, buf[4] | buf[5] << 8
        out.append((cm / 100 if 30 <= cm < 17900 else None, strength))      # it reports 180 m when nothing comes back
        del buf[:9]
    return out
