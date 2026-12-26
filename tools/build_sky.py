"""Real sky and Moon data -> web assets.

Usage: python -I tools/build_sky.py <raw_dir> <public_dir>
Sources: NASA SVS Deep Star Maps 2020, HYG v4.1, LRO LOLA/LROC, WMAP 9-year ILC.
"""
import csv, json, math, struct, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
Image.MAX_IMAGE_PIXELS = None
rng = np.random.default_rng(7)


def save(arr, name, q=88, **kw):
    """Save a 0..1 float array as WebP with a little dither so gradients do not band."""
    a = np.clip(arr * 255 + rng.uniform(-0.5, 0.5, arr.shape), 0, 255).astype(np.uint8)
    path = OUT / "tex" / name
    Image.fromarray(a).save(path, "WEBP", quality=q, method=5, **kw)
    print(name, a.shape, f"{path.stat().st_size/1024:.0f} KB", flush=True)


def milky_way():
    import OpenEXR
    ch = OpenEXR.File(str(RAW / "milkyway_2020_4k.exr")).channels()
    rgb = ch["RGB"].pixels if "RGB" in ch else np.stack([ch[c].pixels for c in "RGB"], -1)
    rgb = np.maximum(rgb.astype(np.float32)[..., :3], 0)
    p = np.percentile(rgb.max(-1), 99.93)
    # sqrt encode; the shader squares it back to linear light
    save(np.sqrt(np.clip(rgb / p, 0, 1)), "milkyway.webp", 86)


def stars():
    rows, near = [], []
    with open(RAW / "hygdata_v41.csv", newline="") as f:
        for r in csv.DictReader(f):
            if r["id"] == "0":
                continue
            mag, ra, dec = float(r["mag"]), float(r["ra"]) * 15, float(r["dec"])
            ci = float(r["ci"]) if r["ci"] else 0.6
            pc = float(r["dist"])
            if mag <= 7.2:
                rows.append((ra, dec, mag, ci))
            if mag <= 6.0 and 0 < pc < 45:
                name = r["proper"] or ""
                desig = f'{r["bayer"]}|{r["flam"]}|{r["con"]}|{r["gl"]}|{r["hd"]}'
                near.append(dict(name=name, d=desig, con=r["con"], ly=round(pc * 3.26156, 2),
                                 ra=round(ra, 4), dec=round(dec, 4), mag=round(mag, 2), ci=round(ci, 2)))
    rows.sort(key=lambda s: s[2])
    buf = b"".join(struct.pack("<ffff", *s) for s in rows)
    (OUT / "data" / "stars.bin").write_bytes(buf)
    near.sort(key=lambda s: s["ly"])
    (OUT / "data" / "near-stars.raw.json").write_text(json.dumps(near))
    print("stars", len(rows), len(buf), "near", len(near), near[:3], flush=True)


def moon():
    h = np.fromfile(RAW / "ldem_16.img", "<i2").reshape(2880, 5760).astype(np.float32) * 0.5  # metres
    h = np.roll(h, 2880, 1)  # LOLA starts at lon 0; put lon 0 in the middle
    H, W = h.shape
    lat = (0.5 - (np.arange(H) + 0.5) / H) * math.pi
    cell = math.pi * 1737400 / H
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * cell * np.maximum(np.cos(lat), 0.05))[:, None]
    dy = np.gradient(h, axis=0) / -cell
    ex = 2.4  # relief exaggeration for the shading only
    n = np.stack([-dx * ex, -dy * ex, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    small = np.stack([np.asarray(Image.fromarray(n[..., i]).resize((4096, 2048), Image.LANCZOS)) for i in range(3)], -1)
    small /= np.linalg.norm(small, axis=-1, keepdims=True)
    save(small * 0.5 + 0.5, "moon-normal.webp", 88)
    lo, hi = h.min(), h.max()
    print("height range m", lo, hi)
    save((np.asarray(Image.fromarray(h).resize((2048, 1024), Image.LANCZOS)) - lo) / (hi - lo), "moon-height.webp", 95)


def moon_color():
    import subprocess
    out = OUT / "tex" / "moon-color.webp"
    subprocess.run(["magick", str(RAW / "lroc_color_16bit_srgb_4k.tif"), "-depth", "8", "-quality", "84", str(out)], check=True)
    print("moon-color", out.stat().st_size // 1024, "KB", flush=True)


def ring_nested(nside, z, phi):
    """HEALPix NESTED pixel index for (z, phi) arrays."""
    za, tt = np.abs(z), (phi % (2 * np.pi)) / (np.pi / 2)
    eq = za <= 2 / 3
    t1, t2 = nside * (0.5 + tt), nside * z * 0.75
    jp, jm = (t1 - t2).astype(np.int64), (t1 + t2).astype(np.int64)
    ifp, ifm = jp // nside, jm // nside
    face_eq = np.where(ifp == ifm, (ifp & 3) + 4, np.where(ifp < ifm, ifp & 3, (ifm & 3) + 8))
    ix_eq, iy_eq = jm & (nside - 1), nside - (jp & (nside - 1)) - 1
    ntt = np.minimum(tt.astype(np.int64), 3)
    tp, tmp = tt - ntt, nside * np.sqrt(3 * (1 - za))
    jp2, jm2 = np.minimum((tp * tmp).astype(np.int64), nside - 1), np.minimum(((1 - tp) * tmp).astype(np.int64), nside - 1)
    north = z >= 0
    face_p = np.where(north, ntt, ntt + 8)
    ix_p, iy_p = np.where(north, nside - jm2 - 1, jp2), np.where(north, nside - jp2 - 1, jm2)
    face, ix, iy = np.where(eq, face_eq, face_p), np.where(eq, ix_eq, ix_p), np.where(eq, iy_eq, iy_p)

    def spread(v):
        r = np.zeros_like(v)
        for b in range(13):
            r |= ((v >> b) & 1) << (2 * b)
        return r
    return face * nside * nside + spread(ix) + 2 * spread(iy)


def cmb():
    raw = (RAW / "wmap_ilc_9yr_v5.fits").read_bytes()
    pos, hdrs = 0, []
    while pos < len(raw) and len(hdrs) < 2:
        cards = {}
        end = False
        while not end:
            block = raw[pos:pos + 2880]; pos += 2880
            for i in range(0, 2880, 80):
                c = block[i:i + 80].decode("ascii")
                if c.startswith("END"):
                    end = True; break
                if "=" in c[:10]:
                    cards[c[:8].strip()] = c[10:].split("/")[0].strip().strip("' ")
        hdrs.append((cards, pos))
        if len(hdrs) == 1 and int(cards.get("NAXIS", 0)) == 0:
            continue
    c, start = hdrs[1]
    rowlen, nrows = int(c["NAXIS1"]), int(c["NAXIS2"])
    print({k: c[k] for k in c if k.startswith(("TFORM", "TTYPE", "NSIDE", "ORDER"))}, flush=True)
    t = np.frombuffer(raw, ">f4", rowlen // 4 * nrows, start).reshape(nrows, -1)[:, 0].astype(np.float32)
    nside = int(round(math.sqrt(t.size / 12)))
    H, W = 1024, 2048
    lat = (0.5 - (np.arange(H) + 0.5) / H) * np.pi
    lon = (np.arange(W) + 0.5) / W * 2 * np.pi
    z, phi = np.broadcast_to(np.sin(lat)[:, None], (H, W)), np.broadcast_to(lon[None], (H, W))
    m = t[ring_nested(nside, z, phi)]
    m = ndi.gaussian_filter(m, 1.2, mode=("nearest", "wrap"))
    s = np.std(m)
    save(np.clip(m / (6 * s) + 0.5, 0, 1), "cmb.webp", 90)


jobs = [milky_way, stars, moon, moon_color, cmb]
with ThreadPoolExecutor(5) as ex:
    for f in [ex.submit(j) for j in jobs]:
        f.result()
