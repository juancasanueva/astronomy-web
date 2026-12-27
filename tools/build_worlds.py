"""Global maps of the planets and moons -> WebP, longitude 0 in the middle, north up.

Alpha marks what a spacecraft has actually seen. Sources are listed in SOURCES; download them into <in_dir> first.
Usage: python -I tools/build_worlds.py <in_dir> <public/tex/worlds> [names...]
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

Image.MAX_IMAGE_PIXELS = None
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
NOAA, SSS = "https://sos.noaa.gov/ftp_mirror/astronomy/", "https://www.solarsystemscope.com/textures/download/"
SOURCES = {  # local name: address
    "sss_mercury.jpg": SSS + "8k_mercury.jpg", "venus_sos.jpg": NOAA + "venus/original/4096.jpg", "sss_venus_air.jpg": SSS + "4k_venus_atmosphere.jpg",
    "sss_earth.jpg": SSS + "8k_earth_daymap.jpg", "sss_night.jpg": SSS + "8k_earth_nightmap.jpg", "sss_clouds.jpg": SSS + "8k_earth_clouds.jpg",
    "mars_rm.jpg": NOAA + "mars/textures/red-mars11k.jpg", "mola.img": "https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img",
    "phobos.jpg": NOAA + "mars_moons/phobos/3600.jpg", "deimos.jpg": NOAA + "mars_moons/deimos/1024.jpg", "ceres.png": NOAA + "ceres/2048.png",
    "jupiter_sos.jpg": NOAA + "jupiter/still/4096.jpg", "io_usgs.jpg": NOAA + "io/usgs/4096.jpg", "europa.jpg": NOAA + "europa/4096.jpg",
    "ganymede.jpg": NOAA + "ganymede/4096.jpg", "callisto.jpg": NOAA + "callisto/2400.jpg", "sss_saturn.jpg": SSS + "8k_saturn.jpg",
    "mimas.jpg": NOAA + "mimas/4096.jpg", "enceladus.jpg": NOAA + "enceladus/8192.jpg", "tethys.jpg": NOAA + "tethys/4096.jpg", "dione.jpg": NOAA + "dione/4096.jpg",
    "rhea.jpg": NOAA + "rhea/4096.jpg", "titan_col.png": NOAA + "titan/color/4096.png", "iapetus.jpg": NOAA + "iapetus/4096.jpg",
    "uranus_sos.jpg": NOAA + "uranus/original/1024.jpg", "miranda.jpg": NOAA + "uranus_moons/miranda/2048.jpg", "ariel.jpg": NOAA + "uranus_moons/ariel/2048.jpg",
    "umbriel.jpg": NOAA + "uranus_moons/umbriel/3600.jpg", "titania.jpg": NOAA + "uranus_moons/titania/2048.jpg", "oberon.jpg": NOAA + "uranus_moons/oberon/2048.jpg",
    "neptune_sos.jpg": NOAA + "neptune/2048.jpg", "triton.jpg": NOAA + "triton/4096.jpg", "pluto.png": NOAA + "pluto/4096.png", "charon.jpg": NOAA + "charon/5000.jpg",
}


def load(name, width, roll=False, mode="RGB"):
    """`roll` is for maps centred elsewhere: True for longitude 180, or the longitude in their middle."""
    im = Image.open(SRC / name).convert(mode).resize((width, width // 2), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    return np.roll(a, round(width * (180 if roll is True else roll) / 360), 1) if roll else a


def save(name, a, q=82, small=True):
    a = np.clip(a, 0, 1)
    im = Image.fromarray(np.round(a * 255).astype(np.uint8))
    im.save(OUT / f"{name}.webp", quality=q, method=6, alpha_quality=90)
    if small:
        im.resize((512, 256), Image.LANCZOS).save(OUT / f"{name}-s.webp", quality=78, method=6)


def tint(a, colour, sat=1.0, gain=1.0):
    l = a @ np.float32([0.3, 0.59, 0.11])
    return (l[..., None] + (a - l[..., None]) * sat) * np.float32(colour) * gain


def unseen(a, flat, tol, edge, grow=6):
    """Fades out the flat filler that touches the top or bottom edge, and hides it under the average colour."""
    blank = np.abs(a - np.float32(flat) / 255).max(-1) < tol / 255
    blank = ndi.binary_opening(blank, iterations=2)
    lab, _ = ndi.label(blank)
    ids = np.unique(lab[0 if edge == "top" else -1])
    known = ~np.isin(lab, ids[ids > 0])
    known = ndi.binary_opening(ndi.binary_fill_holes(known), iterations=grow)
    known = ndi.binary_erosion(known, iterations=grow, border_value=1)
    lab, count = ndi.label(known)
    size = ndi.sum_labels(known, lab, np.arange(count + 1))
    known = np.isin(lab, np.flatnonzero(size > 0.15 * size.max()))
    m = np.clip(ndi.gaussian_filter(known.astype(np.float32), grow, mode=("nearest", "wrap")) * 2 - 1, 0, 1)
    mean = a[m > 0.9].mean(0)
    return np.dstack([a * m[..., None] + mean * (1 - m[..., None]), m])


def normals(h, radius_m, strength):
    """Slope of a height map in metres, as a tangent-space normal (x east, y north)."""
    n, w = h.shape
    lat = (0.5 - (np.arange(n) + 0.5) / n) * np.pi
    cell = np.pi * radius_m / n
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * cell * np.maximum(np.cos(lat), 0.08))[:, None]
    dy = -np.gradient(h, cell, axis=0)
    v = np.dstack([-dx * strength, -dy * strength, np.ones_like(h)])
    return v / np.linalg.norm(v, axis=2, keepdims=True) * 0.5 + 0.5


def mercury():
    save("mercury", tint(load("sss_mercury.jpg", 4096), [1.0, 0.955, 0.9], 0.6), 80)

def venus():
    save("venus", load("venus_sos.jpg", 4096), 76)
    save("venus-air", load("sss_venus_air.jpg", 2048), 80, False)

def earth():
    save("earth", load("sss_earth.jpg", 4096), 84)
    save("earth-clouds", load("sss_clouds.jpg", 4096, mode="L"), 74, False)
    n = load("sss_night.jpg", 4096)
    save("earth-night", np.clip((n[..., 0] - 0.045) * 1.15, 0, 1), 78, False)

def mars():
    a = tint(load("mars_rm.jpg", 4096, True), [1.09, 0.93, 0.80], 0.92)
    save("mars", a, 82)
    h = np.fromfile(SRC / "mola.img", ">i2").reshape(2880, 5760).astype(np.float32)
    h = np.roll(ndi.zoom(h, (2048 / 2880, 4096 / 5760), order=1, mode="nearest"), 2048, 1)
    save("mars-normal", normals(h, 3389500, 5.0), 88, False)

def ceres():
    """This map stops short of the poles: carry its tone and roughness on to them."""
    a = load("ceres.png", 2048, True)
    seen = np.flatnonzero(a.mean((1, 2)) > 0.12)
    top, bottom = seen[0] + 30, seen[-1] - 30
    n, w = a.shape[:2]
    lat, lon = np.meshgrid((0.5 - (np.arange(n) + 0.5) / n) * np.pi, np.arange(w) / w * 2 * np.pi, indexing="ij")
    p = np.stack([np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)])
    rng = np.random.default_rng(3)
    grain = sum(ndi.map_coordinates(ndi.gaussian_filter(rng.normal(size=(64,) * 3), 0.8, mode="wrap"), (p * f + 100) % 64, order=1, mode="wrap") / k for k, f in ((1, 9), (1.6, 23), (2.4, 60)))
    grain *= a[top:bottom].std() / grain.std()
    tone = a[top:bottom].mean((0, 1)) + grain[..., None]
    y = np.arange(n)
    m = np.clip((np.minimum(y - top, bottom - y)) / 50, 0, 1)[:, None, None]
    save("ceres", tint(a * m + tone * (1 - m), [1.0, 0.97, 0.93]), 82)

def jupiter():
    save("jupiter", tint(load("jupiter_sos.jpg", 4096), [1.03, 0.985, 0.95], 1.22), 84)

def saturn():
    save("saturn", tint(load("sss_saturn.jpg", 2048), [1.02, 0.985, 0.93], 0.85), 84)

def uranus():
    save("uranus", load("uranus_sos.jpg", 1024, mode="L"), 86, False)

def neptune():
    save("neptune", load("neptune_sos.jpg", 2048, mode="L"), 84, False)

def triton():
    a = load("triton.jpg", 4096, True)
    save("triton", unseen(a, [86, 86, 96], 7, "top", 10), 82)

# Southern edge of what New Horizons saw, traced on the map: x of 2048, y of 2048. Below it was polar night, and the source is filled in by guesswork.
PLUTO_EDGE = [
    (0, 1420), (80, 1390), (140, 1345), (200, 1275), (240, 1225), (280, 1190), (340, 1235), (400, 1260), (520, 1270), (610, 1265), (680, 1320), (760, 1370), (850, 1395),
    (940, 1395), (1010, 1370), (1080, 1325), (1140, 1295), (1200, 1350), (1280, 1385), (1380, 1410), (1480, 1415), (1560, 1400), (1620, 1365), (1680, 1335), (1740, 1370),
    (1820, 1410), (1880, 1440), (1940, 1445), (2048, 1420),
]

def pluto():
    a = load("pluto.png", 4096)
    edge = np.interp(np.arange(4096) / 2, *zip(*PLUTO_EDGE)) - 12
    m = np.clip((edge[None] - np.arange(2048)[:, None]) / 24 + 0.5, 0, 1).astype(np.float32)
    mean = a[m > 0.9].mean(0)
    save("pluto", np.dstack([a * m[..., None] + mean * (1 - m[..., None]), m]), 82)

def charon():
    save("charon", unseen(tint(load("charon.jpg", 4096), [1.0, 0.97, 0.94]), [0, 0, 0], 9, "bottom", 8), 80)

def simple(name, src, width, roll, colour=(1, 1, 1), sat=1.0, gain=1.0, q=82):
    save(name, tint(load(src, width, roll), colour, sat, gain), q)

def voyager(name, src, flat, tol, colour=(1, 1, 1), grow=5, roll=False):
    save(name, unseen(load(src, 2048, roll), flat, tol, "top", grow) * np.float32([*colour, 1]), 84)


JOBS = {
    "mercury": mercury, "venus": venus, "earth": earth, "mars": mars, "ceres": ceres, "jupiter": jupiter, "saturn": saturn, "uranus": uranus, "neptune": neptune,
    "triton": triton, "pluto": pluto, "charon": charon,
    "phobos": (simple, "phobos.jpg", 2048, False, (1.0, 0.94, 0.88)), "deimos": (simple, "deimos.jpg", 1024, False, (1.0, 0.95, 0.88)),
    "io": (simple, "io_usgs.jpg", 4096, True, (1.02, 0.98, 0.86), 1.05), "europa": (simple, "europa.jpg", 4096, True, (1.03, 0.99, 1.0), 0.9),
    "ganymede": (simple, "ganymede.jpg", 4096, True), "callisto": (simple, "callisto.jpg", 2048, True, (1.0, 1.0, 1.05), 0.75),
    "mimas": (simple, "mimas.jpg", 2048, False, (1.0, 0.99, 0.97)), "enceladus": (simple, "enceladus.jpg", 4096, False, (0.98, 1.0, 1.02), 1.0, 1.05),
    "tethys": (simple, "tethys.jpg", 2048, False, (1, 1, 1), 0.6), "dione": (simple, "dione.jpg", 2048, False, (1.0, 0.99, 0.97)),
    "rhea": (simple, "rhea.jpg", 2048, False, (1, 1, 0.99), 0.7), "titan": (simple, "titan_col.png", 2048, False), "iapetus": (simple, "iapetus.jpg", 4096, False),
    "miranda": (voyager, "miranda.jpg", [98, 82, 82], 6), "ariel": (voyager, "ariel.jpg", [0, 0, 0], 12, (1.0, 0.97, 0.95), 5, 180),
    "umbriel": (voyager, "umbriel.jpg", [0, 0, 0], 14, (0.98, 0.97, 1.0), 5, 270), "titania": (voyager, "titania.jpg", [0, 0, 0], 26), "oberon": (voyager, "oberon.jpg", [0, 0, 0], 16, (1.0, 0.95, 0.92)),
}


def run(name):
    job = JOBS[name]
    if isinstance(job, tuple):
        job[0](name, *job[1:])
    else:
        job()
    return name


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(5) as ex:
        for n in ex.map(run, sys.argv[3:] or JOBS):
            print(n, " ".join(f"{p.name}:{p.stat().st_size // 1024}K" for p in sorted(OUT.glob(f"{n}*.webp"))), flush=True)
