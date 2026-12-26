"""The engraved cover of the Golden Record, redrawn as line art. Usage: python -I tools/build_record.py <out_svg>"""
import math
import sys

S = 2048
o = []


def line(x1, y1, x2, y2, w=7):
    o.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke-width="{w}"/>')


def circle(x, y, r, w=7, fill="none"):
    o.append(f'<circle cx="{x}" cy="{y}" r="{r}" stroke-width="{w}" fill="{fill}"/>')


def ticks(x, y, ang, bits, step=17, size=13):
    """Binary numbers along a line: 1 is a bar across it, 0 is a dash along it."""
    for i, b in enumerate(bits):
        px, py = x + math.cos(ang) * step * i, y + math.sin(ang) * step * i
        a = ang + (math.pi / 2 if b == "1" else 0)
        k = size if b == "1" else size * 0.45
        line(px - math.cos(a) * k, py - math.sin(a) * k, px + math.cos(a) * k, py + math.sin(a) * k, 5)


# pulsar map: fourteen pulsars and the line to the galactic centre
cx, cy = 650, 1390
pulsars = [(17, 330, "101100111"), (43, 420, "1101000101"), (71, 300, "10011011"), (98, 380, "1110010011"), (121, 250, "1010011"), (149, 410, "100101101"),
           (171, 300, "11011001"), (196, 360, "1000111011"), (223, 270, "10110100"), (248, 400, "110010111"), (274, 330, "1011100"), (301, 430, "10001101"),
           (322, 290, "111010110"), (341, 390, "101001011")]
for deg, r, bits in pulsars:
    a = math.radians(deg)
    line(cx, cy, cx + math.cos(a) * r, cy + math.sin(a) * r, 5)
    n = len(bits) * 17
    ticks(cx + math.cos(a) * (r - n), cy + math.sin(a) * (r - n), a, bits)
line(cx, cy, cx + 640, cy, 5)
line(cx + 640, cy - 16, cx + 640, cy + 16, 5)

# how to play it: the record from above with its stylus, then from the side
x, y = 560, 610
circle(x, y, 212); circle(x, y, 70, 5); circle(x, y, 9, 5, "white")
for i in range(3):
    circle(x, y, 190 - i * 13, 2.5)
line(x + 120, y - 330, x + 60, y - 168, 7); line(x + 90, y - 330, x + 150, y - 330, 7)
for i in range(44):
    if "11010011101011010010110111001011010011010111"[i] == "1":
        a = -math.pi / 2 + i / 44 * 2 * math.pi
        line(x + math.cos(a) * 236, y + math.sin(a) * 236, x + math.cos(a) * 262, y + math.sin(a) * 262, 5)
line(x - 212, 935, x + 212, 935, 9); line(x - 30, 935, x - 30, 905, 6); line(x + 30, 935, x + 30, 905, 6)
ticks(x - 200, 985, 0, "1011010110010110", 26, 11)

# how to read the pictures
bx = 1080
pts = " ".join(f"{bx + i * 7:.0f},{420 + 48 * math.sin(i * .9) * math.exp(-((i % 26) / 9)):.0f}" for i in range(92))
o.append(f'<polyline points="{pts}" stroke-width="6"/>')
ticks(bx + 20, 500, 0, "10110100", 24, 11); ticks(bx + 330, 500, 0, "11010110", 24, 11)
o.append(f'<rect x="{bx}" y="560" width="290" height="220" stroke-width="7"/>')
for i in range(1, 14):
    line(bx + i * 20.7, 560, bx + i * 20.7, 780, 3)
o.append(f'<rect x="{bx + 350}" y="560" width="290" height="220" stroke-width="7"/>')
circle(bx + 495, 670, 82, 7)
line(bx + 145, 830, bx + 495, 830, 5)

# hydrogen, the unit of time and length
hx, hy = 1500, 1560
for k in (-1, 1):
    circle(hx + k * 118, hy, 74, 7); circle(hx + k * 118, hy, 9, 5, "white")
    line(hx + k * 118, hy - 74, hx + k * 118, hy - 112, 6)
line(hx - 44, hy, hx + 44, hy, 6); line(hx, hy - 14, hx, hy + 14, 6)

circle(1024, 1024, 985, 12); circle(1024, 1024, 960, 4); circle(1024, 1024, 26, 8)
open(sys.argv[1], "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="{S}" height="{S}"><rect width="{S}" height="{S}" fill="black"/><g stroke="white" fill="none" stroke-linecap="round">{"".join(o)}</g></svg>')
