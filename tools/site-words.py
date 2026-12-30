# Cuts the four names out of Fredoka as single clean outlines, so the big lettering can be hollow without the font's overlapping strokes showing.
# pip install fonttools brotli skia-pathops, then python3 tools/site-words.py from this repository.
import json
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from pathops import Path, simplify
f = TTFont("site/media/fredoka.woff2"); ax = {a.axisTag: a.defaultValue for a in f["fvar"].axes}; ax["wght"] = 700
f = instantiateVariableFont(f, ax); gs, cm, hm = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
out = {}
for key, word in dict(hoopoe="Hoopoe", aetos="Aëtos", proteus="Proteus", bowseye="Bowseye").items():
    x, letters, box = 0, [], [1e9, 1e9, -1e9, -1e9]
    for ch in word:
        g = cm[ord(ch)]; p = Path(); gs[g].draw(TransformPen(p.getPen(glyphSet=gs), (1, 0, 0, -1, x, 0))); p.simplify(fix_winding=True)
        b = p.bounds; box = [min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3])]
        s = SVGPathPen(None, ntos=lambda v: str(round(v))); p.draw(s); letters.append(s.getCommands()); x += hm[g][0] * .965
    out[key] = {"box": [round(box[0]), round(box[1]), round(box[2] - box[0]), round(box[3] - box[1])], "letters": letters}
open("site/js/words.js", "w").write("// The four names as outlines, one path a letter. Made by tools/site-words.py from Fredoka (SIL Open Font License).\nexport const WORDS = " + json.dumps(out, separators=(",", ":")) + ";\n")
print({k: v["box"] for k, v in out.items()})
