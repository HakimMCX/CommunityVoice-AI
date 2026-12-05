"""Creates a small synthetic test picture (grey road, yellow line, dark hole) for API tests.

No real photo is needed and nothing personal is in it.
Run:  python scripts/make-test-image.py
Writes: scripts/test-image.png and scripts/test-image.b64 (git-ignored)
"""
import base64
import os
import struct
import zlib

WIDTH, HEIGHT = 480, 320


def pixel(x, y):
    # dark pothole (ellipse) in the middle of the road
    cx, cy, rx, ry = 250, 200, 90, 45
    if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
        return (35, 30, 28)
    # yellow centre line
    if 150 <= y <= 158 and (x // 40) % 2 == 0:
        return (230, 200, 40)
    # sky at the top, road below
    if y < 80:
        return (150, 190, 225)
    return (110, 110, 112)


rows = b"".join(
    b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(WIDTH)) for y in range(HEIGHT)
)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


png = (
    b"\x89PNG\r\n\x1a\n"
    + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))
    + chunk(b"IDAT", zlib.compress(rows, 9))
    + chunk(b"IEND", b"")
)

here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "test-image.png"), "wb") as f:
    f.write(png)
with open(os.path.join(here, "test-image.b64"), "w", encoding="ascii") as f:
    f.write(base64.b64encode(png).decode("ascii"))
print(f"test-image.png written ({len(png)} bytes)")
