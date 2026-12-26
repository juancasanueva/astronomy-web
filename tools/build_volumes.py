"""Procedural volumes -> web assets: the pillars, a spiral galaxy and the cosmic web.

Usage: python -I tools/build_volumes.py <public_dir> [pillars galaxy web]
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import fft
from scipy import ndimage as ndi

OUT = Path(sys.argv[1])


def save(arr, name, q):
    a = np.clip(arr * 255 + np.random.default_rng(1).uniform(-0.5, 0.5, arr.shape), 0, 255).astype(np.uint8)
    path = OUT / "tex" / name
    Image.fromarray(a).save(path, "WEBP", quality=q, method=5)
    print(name, a.shape, f"{path.stat().st_size/1024:.0f} KB", flush=True)


def spectral_noise(shape, beta, seed, kmin=0.0):
    """Periodic Gaussian noise with power k^-beta, normalised to zero mean and unit deviation."""
    r = np.random.default_rng(seed).standard_normal(shape).astype(np.float32)
    f = np.fft.rfftn(r)
    ks = [np.fft.fftfreq(n) * n for n in shape[:-1]] + [np.fft.rfftfreq(shape[-1]) * shape[-1]]
    k = np.sqrt(sum(g ** 2 for g in np.meshgrid(*ks, indexing="ij", sparse=True)))
    k = np.where(k == 0, 1, k)
    f *= k ** (-beta / 2) * (k >= kmin)
    f.flat[0] = 0
    n = np.fft.irfftn(f, s=shape, axes=range(len(shape))).astype(np.float32)
    return (n - n.mean()) / n.std()


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def pillars():
    NZ, NY, NX = 144, 224, 160            # slices, height, width
    z, y, x = np.meshgrid(np.linspace(-0.9, 0.9, NZ), np.linspace(0, 2.8, NY), np.linspace(-1, 1, NX), indexing="ij")
    x, y, z = (a.astype(np.float32) for a in (x, y, z))
    big = spectral_noise((NZ, NY, NX), 3.6, 3, 1)
    mid = spectral_noise((NZ, NY, NX), 3.0, 4, 5)
    fine = spectral_noise((NZ, NY, NX), 2.4, 5, 12)
    wx, wz = spectral_noise((NZ, NY, NX), 4.2, 8, 1) * 0.055, spectral_noise((NZ, NY, NX), 4.2, 9, 1) * 0.055
    px, pz = x + wx, z + wz
    # base x, base z, tip height, base radius, tip radius, lean x, lean z, bend
    columns = [(-0.50, 0.10, 2.42, 0.25, 0.115, 0.16, -0.10, 0.10),
               (0.10, -0.24, 1.78, 0.21, 0.085, 0.13, 0.12, -0.08),
               (0.56, 0.16, 1.30, 0.19, 0.070, 0.12, -0.06, 0.07),
               (-0.12, 0.46, 0.80, 0.16, 0.050, 0.05, 0.05, 0.04)]
    d = np.full_like(x, 9.0)
    for bx, bz, tip, r0, r1, lx, lz, bend in columns:
        t = np.clip(y / tip, 0, 1)
        cx, cz = bx + lx * t + bend * np.sin(t * 3.0), bz + lz * t
        r = r0 + (r1 - r0) * t ** 0.75
        r = r * (1 + 0.42 * np.exp(-((t - 0.93) / 0.075) ** 2) - 0.22 * np.exp(-((t - 0.76) / 0.08) ** 2))
        cap = np.maximum(y - tip, 0)
        sd = np.sqrt((px - cx) ** 2 + (pz - cz) ** 2 + (cap * 1.0) ** 2) - r
        d = np.minimum(d, sd)
    base = y - (0.26 + 0.12 * big + 0.16 * np.exp(-((x + 0.35) / 0.4) ** 2))
    k = 0.16
    h = np.clip(0.5 + 0.5 * (base - d) / k, 0, 1)
    d = base * (1 - h) + d * h - k * h * (1 - h)
    d = d + 0.030 * mid + 0.013 * fine + 0.012 * big
    core = smooth(0.030, -0.045, d)
    haze = np.exp(-np.maximum(d, 0) / 0.13) * np.clip(0.5 + 0.38 * mid + 0.25 * big, 0, 1.6) * 0.16
    dens = np.clip(core + haze * (1 - core), 0, 1)
    edge = smooth(1.0, 0.86, np.abs(x)) * smooth(0.9, 0.76, np.abs(z)) * smooth(2.8, 2.6, y)
    dens *= edge
    # Starlight arrives from above, slightly from the right and the front.
    L = np.array([0.42, 0.86, 0.30]); L /= np.linalg.norm(L)
    vox = np.array([1.8 / NZ, 2.8 / NY, 2.0 / NX])
    step = 0.024
    od = np.zeros_like(dens)
    small = dens[::2, ::2, ::2]
    odS = np.zeros_like(small)
    for i in range(1, 60):
        sh = np.array([L[2], L[1], L[0]]) * step * i / (vox * 2)
        odS += ndi.shift(small, -sh, order=1, mode="constant", cval=0)
    od = ndi.zoom(odS, 2, order=1)[:NZ, :NY, :NX]
    light = np.exp(-od * step * 26)
    g = np.stack(np.gradient(ndi.gaussian_filter(dens, 1.1), *vox), 0)
    gl = np.sqrt((g ** 2).sum(0)) + 1e-4
    facing = np.clip(-(g[0] * L[2] + g[1] * L[1] + g[2] * L[0]) / gl, 0, 1)
    rim = light * facing * smooth(0.5, 7.0, gl)
    save_atlas(np.stack([np.sqrt(dens), np.sqrt(np.clip(light, 0, 1)), np.clip(rim, 0, 1) ** 0.6], -1), "pillars.webp", 16, 88)
    n = spectral_noise((32, 32, 32), 1.9, 21, 2)
    (OUT / "data" / "noise32.bin").write_bytes(np.clip(n * 42 + 128, 0, 255).astype(np.uint8).tobytes())


def save_atlas(vol, name, cols, q):
    NZ, NY, NX, C = vol.shape
    rows = -(-NZ // cols)
    atlas = np.zeros((rows * NY, cols * NX, C), np.float32)
    for i in range(NZ):
        r, c = divmod(i, cols)
        atlas[r * NY:(r + 1) * NY, c * NX:(c + 1) * NX] = vol[i]
    save(atlas[..., 0] if C == 1 else atlas, name, q)


def galaxy():
    N = 2048
    v = np.linspace(-1, 1, N, dtype=np.float32)
    x, y = np.meshgrid(v, v)
    r, th = np.hypot(x, y) + 1e-5, np.arctan2(y, x)
    pitch = np.tan(np.radians(15.5))
    u, w = np.log(r) , th - np.log(r) / pitch     # w is constant along an arm
    M = 1024
    n1, n2 = spectral_noise((M, M), 2.3, 31, 2), spectral_noise((M, M), 1.7, 32, 6)
    n3 = spectral_noise((M, M), 2.6, 33, 1)

    def samp(n, a, b):
        return ndi.map_coordinates(n, [(a * M) % M, (b * M) % M], order=1, mode="grid-wrap")
    wn = w / (2 * np.pi)
    streak = samp(n1, u * 0.85, wn) * 0.55 + samp(n2, u * 1.9, wn * 2) * 0.45   # sheared along the arms
    cloud = samp(n1, x * 0.5 + 0.5, y * 0.5 + 0.5)
    speck = samp(n2, x * 1.5 + 0.5, y * 1.5 + 0.5)
    warp = 0.32 * samp(n3, x * 0.5 + 0.5, y * 0.5 + 0.5)
    phase = 2 * w + warp * 2.2
    arm = np.exp((np.cos(phase) - 1) * 2.6)
    arm2 = np.exp((np.cos(phase + 2.3 + 0.8 * streak) - 1) * 3.5) * 0.45
    arms = (arm + arm2) * smooth(0.07, 0.24, r)
    edge = smooth(1.0, 0.62, r)
    disc = np.exp(-r * 4.0) * edge
    old = np.exp(-(r / 0.055) ** 0.62 * 1.15) * 3.2 + disc * (0.42 + 0.35 * arms + 0.10 * streak)
    young = np.exp(-r * 2.35) * edge * arms * np.clip(0.55 + 0.5 * streak + 0.3 * cloud, 0, 3) * 0.95
    hii = np.clip(speck * 0.5 + streak * 0.55 - 1.05, 0, 2) * arms * np.exp(-r * 2.0) * edge * 1.6
    lane = np.exp((np.cos(phase + 0.85) - 1) * 5.5)          # dust hugs the inner edge of each arm
    fil = np.clip(0.42 + 0.7 * streak + 0.35 * cloud + 0.2 * speck, 0, 2.4)
    dust = (lane * 0.9 + 0.22 * arms + 0.12) * fil * smooth(0.02, 0.12, r) * np.exp(-r * 1.5) * edge
    rgb = np.stack([old, young, hii], -1)
    save(np.sqrt(np.clip(rgb / np.array([1.6, 0.62, 0.7], np.float32), 0, 1)), "galaxy.webp", 90)
    save(np.sqrt(np.clip(dust / 1.1, 0, 1)), "galaxy-dust.webp", 90)


EPOCHS = (0.28, 0.55, 1.0)                                # both shared with src/scenes/unmaking.ts
FALL = 0.11


def web():
    """A particle-mesh gravity simulation in an expanding, matter-only universe, integrated in the scale factor a."""
    n, m, steps = 128, 160, 30
    rng = np.random.default_rng(2026)

    def waves(k):
        full, half = np.fft.fftfreq(k) * k, np.fft.rfftfreq(k) * k
        g = np.meshgrid(full, full, half, indexing="ij", sparse=True)
        k2 = g[0] ** 2 + g[1] ** 2 + g[2] ** 2
        k2[0, 0, 0] = 1
        return g, k2
    g, k2 = waves(n)
    k = np.sqrt(k2) * 2 * np.pi / 220.0                      # box of 220 Mpc/h
    q = k / 0.19
    T = np.log(1 + 2.34 * q) / (2.34 * q) * (1 + 3.89 * q + (16.1 * q) ** 2 + (5.46 * q) ** 3 + (6.71 * q) ** 4) ** -0.25
    P = k * T ** 2 * np.exp(-(k * 1.7) ** 2)
    d = np.fft.rfftn(rng.standard_normal((n, n, n))) * np.sqrt(P)
    d[0, 0, 0] = 0
    psi = np.stack([np.fft.irfftn(1j * c / k2 * d, s=(n, n, n), axes=(0, 1, 2)) for c in g], -1).reshape(-1, 3)
    psi *= 0.029 / psi.std()                                  # box units at a = 1
    lattice = (np.indices((n, n, n)).reshape(3, -1).T + 0.5) / n
    g, k2 = waves(m)
    g = [c * 2 * np.pi for c in g]
    green = -1 / (k2 * 4 * np.pi ** 2)
    corners = [(i, j, l) for i in (0, 1) for j in (0, 1) for l in (0, 1)]

    def cells(x):
        u = (x % 1) * m
        i0 = np.floor(u).astype(np.int64)
        f = u - i0
        for c in corners:
            w = np.prod(np.where(c, f, 1 - f), axis=1)
            i = (i0 + c) % m
            yield w, (i[:, 0] * m + i[:, 1]) * m + i[:, 2]

    def density(x):
        rho = np.zeros(m ** 3)
        for w, i in cells(x):
            rho += np.bincount(i, w, m ** 3)
        return rho.reshape(m, m, m) * (m ** 3 / len(x))

    def pull(x, a):
        phi = fft.rfftn(density(x) - 1, workers=4) * green * 1.5 / a
        force = [fft.irfftn(-1j * c * phi, s=(m, m, m), workers=4).ravel() for c in g]
        out = np.zeros_like(x)
        for w, i in cells(x):
            for c in range(3):
                out[:, c] += w * force[c][i]
        return out
    a = 0.1
    x, p = lattice + a * psi, a ** 1.5 * psi                  # start on the growing mode
    acc = pull(x, a)
    epochs = []
    for stop in EPOCHS:
        count = max(4, round((stop - a) * steps))
        da = (stop - a) / count
        for _ in range(count):
            p += acc * a ** 0.5 * da / 2
            x += p / (a + da / 2) ** 1.5 * da
            a += da
            acc = pull(x, a)
            p += acc * a ** 0.5 * da / 2
        epochs.append(density(x))
        print("  a", round(a, 2), flush=True)
    psi = x - lattice
    dens = ndi.map_coordinates(ndi.gaussian_filter(epochs[-1], 1.0, mode="wrap"), ((x % 1) * m).T, order=1, mode="grid-wrap")
    dn = np.clip(np.log1p(dens) / np.log1p(np.percentile(dens, 99.5)), 0, 1)
    out = np.empty((n ** 3, 4), np.int8)
    out[:, :3] = np.round(np.clip(psi / FALL * 127 + rng.uniform(-0.5, 0.5, psi.shape), -127, 127))
    out[:, 3] = np.round(dn * 127)
    pick = rng.permutation(n ** 3)[:400_000].astype(np.int64) # a random draw, so any prefix is a fair sample
    (OUT / "data" / "web-psi.bin").write_bytes(np.concatenate([pick.astype("<u4").view(np.int8).reshape(-1, 4), out[pick]], 1).tobytes())
    # the gas at each epoch, as a stack of slices: rows of z, then y, then x
    maps = []
    for e in epochs:
        v = np.fft.rfftn(e)
        f = [np.fft.fftfreq(m) * m, np.fft.fftfreq(m) * m, np.fft.rfftfreq(m) * m]
        v = v[np.ix_(np.abs(f[0]) < 64, np.abs(f[1]) < 64, f[2] < 64)]      # resample to 128 cells
        full = np.zeros((128, 128, 65), complex)
        idx = np.r_[0:64, 65:128]
        full[np.ix_(idx, idx, np.arange(64))] = v
        full *= np.exp(-0.5 * (0.4 * 2 * np.pi / 128) ** 2 * sum(np.meshgrid((np.fft.fftfreq(128) * 128) ** 2, (np.fft.fftfreq(128) * 128) ** 2, np.arange(65.0) ** 2, indexing="ij")))
        r = np.clip(np.fft.irfftn(full, s=(128, 128, 128), axes=(0, 1, 2)) * (128 / m) ** 3, 0, None)
        maps.append(np.clip(np.log1p(r * 2) / np.log1p(180), 0, 1).transpose(2, 1, 0))
    save_atlas(np.concatenate(maps)[..., None], "web.webp", 16, 86)
    print("web", n, "farthest fall", np.percentile(np.abs(psi), [99, 99.95]).round(4), "log density pct", [np.percentile(v, [10, 50, 90, 99]).round(2).tolist() for v in maps], flush=True)


if __name__ == "__main__":
    todo = sys.argv[2:] or ["pillars", "galaxy", "web"]
    with ProcessPoolExecutor(3) as ex:
        for f in [ex.submit(globals()[t]) for t in todo]:
            f.result()
