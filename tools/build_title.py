"""Outlines of the hero title, cut from the variable font at its widest setting, for THREE.ShapeGeometry.

Usage: python -I tools/build_title.py <anybody.woff2> <out_json>
"""
import json
import sys

from fontTools.pens.basePen import decomposeQuadraticSegment
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = TTFont(sys.argv[1])
print({a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes})
font = instantiateVariableFont(font, {"wdth": 150, "wght": 640})
glyphs, cmap, hmtx, upm = font.getGlyphSet(), font.getBestCmap(), font["hmtx"], font["head"].unitsPerEm
out = {}
for word in ("OLD", "LIGHT"):
    x, ops = 0.0, []
    for ch in word:
        g = cmap[ord(ch)]
        pen = DecomposingRecordingPen(glyphs)
        glyphs[g].draw(pen)
        for op, pts in pen.value:
            if op == "closePath":
                continue
            # TrueType curves imply the on-curve points between their control points
            segments = decomposeQuadraticSegment(pts) if op == "qCurveTo" else [pts]
            ops += [[op[0], *[round(v / upm, 4) for p in s for v in (p[0] + x, p[1])]] for s in segments]
        x += hmtx[g][0] + upm * 0.012
    out[word] = {"width": round(x / upm, 4), "ops": ops}
out["cap"] = font["OS/2"].sCapHeight / upm
json.dump(out, open(sys.argv[2], "w"), separators=(",", ":"))
print({k: v["width"] if isinstance(v, dict) else v for k, v in out.items()}, {o[0] for w in ("OLD", "LIGHT") for o in out[w]["ops"]})
