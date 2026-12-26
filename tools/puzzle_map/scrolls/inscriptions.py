"""Extract only the outlines used in the puzzle scroll inscriptions and standards.

TW-Kai 98.1, Ministry of Digital Affairs, Taiwan, CNS11643, Government
Open Data License v1.0. See doc/puzzle-map/scrolls for source and credit.
"""
import json
from pathlib import Path
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

plates = json.loads(Path(__file__).with_name("plates.json").read_text(encoding="utf-8"))
letters = "棋路戰圓滿" + "".join(
    plate["volume"] + plate["theme"] + "".join(plate["verse"]) for plate in plates.values()
)
font = TTFont(sys.argv[1])
glyphs = font.getGlyphSet()
table = font.getBestCmap()
data = {}
for letter in dict.fromkeys(letters):
    glyph = glyphs[table[ord(letter)]]
    path = SVGPathPen(glyphs)
    bounds = BoundsPen(glyphs)
    glyph.draw(path)
    glyph.draw(bounds)
    x, y, right, top = bounds.bounds
    data[letter] = [(right + x) / 2, (top + y) / 2, right - x, top - y, path.getCommands()]
Path(sys.argv[2]).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
