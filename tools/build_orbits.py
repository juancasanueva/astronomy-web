"""Moon orbits and the asteroid catalogue, from NASA/JPL.

Moons: vectors from the Horizons service (2000 to 2050) are fitted with one precessing ellipse per moon.
Asteroids: orbital elements from the Small-Body Database, packed as 16-bit fractions, 7 values each.

Usage: python -I tools/build_orbits.py <src/data> <public/data> [cache_dir]
"""
import hashlib
import json
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SRC, PUB = Path(sys.argv[1]), Path(sys.argv[2])
CACHE = Path(sys.argv[3]) if len(sys.argv) > 3 else None
J2000 = 2451545.0
MOONS = {  # id: Horizons code, centre
    "phobos": (401, 499), "deimos": (402, 499), "io": (501, 599), "europa": (502, 599), "ganymede": (503, 599), "callisto": (504, 599),
    "mimas": (601, 699), "enceladus": (602, 699), "tethys": (603, 699), "dione": (604, 699), "rhea": (605, 699), "titan": (606, 699), "iapetus": (608, 699),
    "ariel": (701, 799), "umbriel": (702, 799), "titania": (703, 799), "oberon": (704, 799), "miranda": (705, 799), "triton": (801, 899), "charon": (901, 999),
}


def fetch(url):
    key = CACHE and CACHE / f"{hashlib.sha1(url.encode()).hexdigest()}.txt"
    if key and key.exists():
        return key.read_text()
    with urllib.request.urlopen(url, timeout=120) as r:
        text = r.read().decode()
    if key:
        key.write_text(text)
    return text


def request(code, centre, start, stop, steps):
    return "https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode({
        "format": "text", "COMMAND": f"'{code}'", "CENTER": f"'500@{centre}'", "EPHEM_TYPE": "VECTORS", "START_TIME": f"'{start}'", "STOP_TIME": f"'{stop}'",
        "STEP_SIZE": f"'{steps}'", "VEC_TABLE": "'2'", "REF_PLANE": "ECLIPTIC", "CSV_FORMAT": "YES", "OUT_UNITS": "KM-S",
    })


def parse(text):
    rows = [l.split(",") for l in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()]
    a = np.array([[float(r[0])] + [float(x) for x in r[2:8]] for r in rows])
    return a[:, 0] - J2000, a[:, 1:4], a[:, 4:7]


unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)


def spin(v, axis, angle):
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    return v * c + np.cross(axis, v) * s + axis * (v @ axis)[:, None] * (1 - c)


def best_rate(t, z, centre, half, n=4001):
    """Rate w that makes z(t) turn like exp(iwt)."""
    w = centre + np.linspace(-half, half, n)
    score = np.abs(np.exp(-1j * np.outer(w, t)) @ z)
    return w[score.argmax()]


def track(t, z, w0, span0):
    """Refines a turning rate over longer and longer baselines."""
    w, base = w0, span0
    total = np.ptp(t)
    while True:
        near = np.abs(t - t.mean()) <= base / 2
        w = best_rate(t[near], z[near], w, 4 / base)
        if base >= total:
            return best_rate(t, z, w, 0.5 / total)
        base = min(total, base * 4)


def fit(item):
    name, close, far = item
    (td, rd, vd), (tl, rl, vl) = parse(close), parse(far)
    t, r, v = np.concatenate([td, tl]), np.concatenate([rd, rl]), np.concatenate([vd, vl])
    n = unit(np.cross(r, v))
    pole = unit(n.mean(0))
    axis, rate = pole, 0.0
    if np.degrees(np.arccos(np.clip(n @ pole, -1, 1))).max() > 0.4:
        # the orbit's pole draws a circle: find its centre, then how fast it goes round
        _, _, vt = np.linalg.svd(n - n.mean(0), full_matrices=False)
        axis = vt[2] * np.sign(vt[2] @ pole)
        e1 = unit(np.cross(axis, [1.0, 0, 0]))
        z = n @ e1 + 1j * (n @ np.cross(axis, e1))
        slow = np.arange(len(t)) >= len(td)
        rate = best_rate(t[slow], z[slow], 0, 2 * np.pi / 700, 60001)
        pole = unit(spin(n, axis, -rate * t).mean(0))
    r = spin(r, axis, -rate * t)
    x = unit(np.cross([0, 0, 1.0], pole))
    y = np.cross(pole, x)
    lam = np.arctan2(r @ y, r @ x)
    d = slice(0, len(td))
    step = np.unwrap(lam[d])
    w = track(t, np.exp(1j * lam), (step[-1] - step[0]) / (td[-1] - td[0]), np.ptp(td))
    wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi
    L0 = np.angle(np.exp(1j * (lam - w * t)).mean())
    for _ in range(4):
        res = wrap(lam - L0 - w * t)
        A = np.stack([np.ones_like(t), t], 1)
        c = np.linalg.lstsq(A, res, rcond=None)[0]
        L0, w = L0 + c[0], w + c[1]
    swing = None
    slow = np.arange(len(t)) >= len(td)
    if name in ("mimas", "tethys"):
        # locked in resonance, the two take turns running ahead and falling behind over seven decades
        ahead = np.unwrap(wrap(lam - L0 - w * t)[slow])
        best = None
        for years in np.arange(60, 82, 0.2):
            nu = 2 * np.pi / (years * 365.25)
            A = np.stack([np.ones(slow.sum()), t[slow], np.sin(nu * t[slow]), np.cos(nu * t[slow])], 1)
            c, left = np.linalg.lstsq(A, ahead, rcond=None)[:2]
            if best is None or left[0] < best[0]:
                best = (left[0], nu, c)
        _, nu, c = best
        L0, w, swing = L0 + c[0], w + c[1], (np.hypot(c[2], c[3]), np.arctan2(c[3], c[2]), nu)
    lead = swing[0] * np.sin(swing[2] * t + swing[1]) if swing else 0
    # leftover swing once per orbit is the eccentricity; its phase drifts with the periapsis
    z = wrap(lam - L0 - w * t - lead) * np.exp(-1j * (L0 + w * t + lead))
    dw = -best_rate(t[slow], z[slow], 0, np.radians(2.2), 1601)
    dw = -best_rate(t[slow], z[slow], -dw, np.radians(0.004), 801)
    a = (np.exp(1j * dw * t[slow]) @ z[slow]) / slow.sum()
    e = abs(a)  # r = 2e sin(L - w) -> |z| averages to e
    w0 = -np.angle(a * 1j)
    if e < 0.0008:
        e, w0, dw = 0.0, 0.0, 0.0
    dist = np.linalg.norm(r, axis=1)
    sma = dist.mean() / (1 + e * e / 2)
    M = L0 + w * t + lead - w0 - dw * t
    E = M.copy()
    for _ in range(8):
        E -= (E - e * np.sin(E) - M) / (1 - e * np.cos(E))
    px, py = sma * (np.cos(E) - e), sma * np.sqrt(1 - e * e) * np.sin(E)
    p = w0 + dw * t
    model = np.outer(px * np.cos(p) - py * np.sin(p), x) + np.outer(px * np.sin(p) + py * np.cos(p), y)
    err = np.degrees(np.linalg.norm(model - r, axis=1) / dist)
    print(f"{name:10} a={sma:12.0f} km  P={2 * np.pi / w:9.4f} d  e={e:.4f}  off by {np.median(err):.2f} deg typically, {err.max():.2f} at worst")
    deg = lambda a: round(float(np.degrees(a) % 360), 5)
    out = {"a": round(float(sma), 1), "e": round(float(e), 5), "L": [deg(L0), round(float(np.degrees(w)), 9)], "peri": [deg(w0), round(float(np.degrees(dw)), 7)], "pole": [round(float(c), 6) for c in pole]}
    if swing:
        out["swing"] = [round(float(np.degrees(swing[0])), 4), deg(swing[1]), round(float(np.degrees(swing[2])), 8)]
    if rate:
        out["turn"] = [*(round(float(c), 6) for c in axis), round(float(np.degrees(rate)), 8)]
    return name, out


def asteroids():
    def query(**extra):
        q = {"fields": "a,e,i,om,w,ma,epoch,H,class", "sb-kind": "a", **extra}
        d = json.loads(fetch("https://ssd-api.jpl.nasa.gov/sbdb_query.api?" + urllib.parse.urlencode(q)))
        return d["data"]

    bright = lambda h: json.dumps({"AND": [f"H|LT|{h}"]})
    sets = [query(**{"sb-cdata": bright(14.5)}), query(**{"sb-class": "TJN", "sb-cdata": bright(14.5)}), query(**{"sb-class": "TNO"}), query(**{"sb-group": "neo", "sb-cdata": bright(18.5)})]
    kind = {"TJN": 1, "TNO": 2, "CEN": 2, "AMO": 3, "APO": 3, "ATE": 3, "IEO": 3}
    seen, rows = set(), []
    for d in sets:
        for a, e, i, om, w, ma, epoch, h, cls in d:
            if None in (a, e, i, om, w, ma, epoch) or (key := (a, e, i, om, w)) in seen:
                continue
            seen.add(key)
            a, e, i, om, w, ma, epoch, h = (float(x or 14) for x in (a, e, i, om, w, ma, epoch, h))
            if not (0.5 < a < 110 and e < 0.92):
                continue
            n = 0.9856076686 / a**1.5
            rows.append((a, e, i, om, w, (ma + n * (J2000 - epoch)) % 360, h, kind.get(cls, 0)))
    r = np.array(rows)
    r = r[np.random.default_rng(5).permutation(len(r))]  # so that any prefix is a fair sample
    q = lambda x: np.clip(np.round(x * 65535), 0, 65535).astype("<u2")
    size = np.clip((18.5 - r[:, 6]) / 19, 0, 1)
    out = np.stack([q(np.log(r[:, 0] / 0.5) / np.log(220)), q(r[:, 1]), q(r[:, 2] / 180), q(r[:, 3] / 360), q(r[:, 4] / 360), q(r[:, 5] / 360), (np.round(size * 255).astype("<u2") << 8) | r[:, 7].astype("<u2")], 1)
    (PUB / "asteroids.bin").write_bytes(out.tobytes())
    print(len(out), "asteroids,", {k: int((r[:, 7] == k).sum()) for k in range(4)}, out.nbytes, "bytes")


if CACHE:
    CACHE.mkdir(parents=True, exist_ok=True)
asteroids()
tables = []
for name, (code, centre) in MOONS.items():  # one request at a time, as JPL asks
    stop = "2026-06-21" if name in ("phobos", "deimos") else "2026-07-31"
    tables.append((name, fetch(request(code, centre, "2026-06-01", stop, 700)), fetch(request(code, centre, "2000-01-01", "2049-12-31", 2600))))
with ThreadPoolExecutor(4) as ex:
    moons = dict(ex.map(fit, tables))
(SRC / "moons.json").write_text("{\n" + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in moons.items()) + "\n}\n")
