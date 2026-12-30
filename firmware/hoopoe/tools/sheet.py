"""Puts the screens drawn by test/run.sh on one picture: python3 tools/sheet.py build/test screens.png (needs pillow)."""
import pathlib, sys
from PIL import Image, ImageDraw
fs = sorted(pathlib.Path(sys.argv[1]).glob("*.pbm")); k = 3; cols = 5; w, h = 128 * k + 16, 64 * k + 30
im = Image.new("RGB", (cols * w, -(-len(fs) // cols) * h), "#ebe1d6"); d = ImageDraw.Draw(im)
for i, f in enumerate(fs):
    x, y = i % cols * w + 8, i // cols * h + 20; m = Image.open(f).convert("L").resize((128 * k, 64 * k), 0); im.paste(Image.composite(Image.new("RGB", m.size, "#c9cdb4"), Image.new("RGB", m.size, "#1a1c22"), m), (x, y)); d.text((x, y - 13), f.stem, fill="#1a100c")
im.save(sys.argv[2])
