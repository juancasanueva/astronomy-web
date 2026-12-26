# Old Light

A scroll-driven journey back through the night sky. Looking up is looking back, so each chapter goes farther out and shows older light: from a mountaintop observatory to the first light in the universe, 13.8 billion years ago, and home again at dawn.

## Run it

```sh
pnpm install
pnpm dev        # development server
pnpm build      # type check and production build in dist/
pnpm test       # unit tests
```

Any static host can serve `dist/`; paths are relative.

## What is real

| On screen | Source |
|---|---|
| Milky Way | NASA SVS, [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851) |
| 19,000 stars and the birthday stars | [HYG v4.1](https://github.com/astronexus/HYG-Database), CC BY-SA 4.0 |
| Moon colour and relief | [NASA CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) and [LRO LOLA](https://pds-geosciences.wustl.edu/missions/lro/lola.htm) |
| First light | [WMAP nine-year map](https://lambda.gsfc.nasa.gov/product/wmap/dr5/) |
| Distances to the Moon, the Sun, Saturn and Voyager 1 | Worked out for the moment the page opens (`src/core/ephemeris.ts`) |
| Light around the black hole | Traced ray by ray around a non-rotating black hole |
| Cosmic web | A particle-mesh gravity simulation, run backwards (`tools/build_volumes.py`) |
| Earth, seen small | Textures from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets) |

The Sun, Saturn, the pillars and Andromeda are modelled. The observatory, Voyager 1 and the ring ice were built in Blender (`blender/old-light.blend`).

`public/data/stars.bin` and `src/data/near-stars.json` are derived from HYG and stay under CC BY-SA 4.0.

## How it fits together

| Path | Role |
|---|---|
| `src/core/` | Logic without a screen (lookback time, ephemeris, birthday star, timeline) and the engine (renderer, grading, jump streaks, sky) |
| `src/scenes/` | One `Stage` per chapter, listed in page order in `index.ts` |
| `src/ui/` | Counter and spectrum, birth-year form, live numbers, sound |
| `index.html` | All the words. Each `.chapter` sets its scroll length; each `.beat` says when it shows |
| `tools/` | Data builders (Python) and browser checks (Node) |

To add a chapter: add a `<section class="chapter">`, add a stage at the same position in `createStages()`, and add its age in `src/ui/live.ts` and its note in `src/ui/sound.ts`.

The page lowers its own resolution when frames run long, respects reduced motion, and stays readable without WebGL or when its code or first scene cannot load.

## Check it in a browser

These need Chromium (set `CHROMIUM` if it is not at `/usr/bin/chromium`).

```sh
node tools/walk.mjs http://localhost:4173/             # walks through the page and reports what breaks
node tools/pace.mjs http://localhost:4173/ 1920x1080   # frame time of every chapter
tools/sheet.sh <out_dir> 1600x900 moon:.3 saturn:.78   # screenshots at a point in a chapter
```

## Rebuild the assets

Only needed when a source or a model changes. Install `numpy scipy pillow OpenEXR fonttools brotli` in a virtual environment; each script's header lists its inputs.

1. `tools/build_sky.py`: sky, stars, Moon and first light from the raw downloads
2. `tools/build_volumes.py`: pillars, Andromeda and the cosmic web (about a minute)
3. Bake and export from Blender, then `tools/pack_bakes.py` and `gltf-transform meshopt`
