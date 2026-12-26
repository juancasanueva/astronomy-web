"""Blender's linear EXR bakes -> WebP, stored as sqrt(x / 4) so lamps can exceed white.

Usage: python -I tools/pack_bakes.py <blender_dir> <tex_dir>
"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image
from scipy import ndimage as ndi

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])


def pack(name, size, q):
    ch = OpenEXR.File(str(SRC / f"bake_{name}.exr")).channels()
    a = (ch["RGB"].pixels if "RGB" in ch else np.stack([ch[c].pixels for c in "RGB"], -1))[..., :3].astype(np.float32)
    s = np.sqrt(np.clip(a / 4, 0, 1))
    med = ndi.median_filter(s, size=(3, 3, 1))                       # drop fireflies, keep texture
    s = np.where(np.abs(s - med) > 0.035, med, s)
    if s.shape[0] != size:
        s = np.stack([np.asarray(Image.fromarray(s[..., i]).resize((size, size), Image.LANCZOS)) for i in range(3)], -1)
    s = np.clip(s * 255 + np.random.default_rng(3).uniform(-0.5, 0.5, s.shape), 0, 255).astype(np.uint8)
    out = OUT / f"{name.replace('_', '-')}.webp"
    Image.fromarray(s).save(out, "WEBP", quality=q, method=5)
    print(out.name, s.shape, f"{out.stat().st_size/1024:.0f} KB", flush=True)


with ThreadPoolExecutor(6) as ex:
    jobs = [("terrain_night", 2560, 90), ("station_night", 2048, 96), ("rocks_night", 1024, 90),
            ("terrain_dawn", 1536, 80), ("station_dawn", 2048, 94), ("rocks_dawn", 1024, 80)]
    for f in [ex.submit(pack, *j) for j in jobs]:
        f.result()
