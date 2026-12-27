# Old Light and Near Light

A site about the sky in two parts, built with three.js and Blender. Both share a header, and a menu that lists every place in either of them.

**Near Light** (`solar-system.html`) is the solar system at its true scale, with every world where it is at this moment. Fly to 33 places, turn time from 1800 to 2050, lift the clouds of Venus and Titan, and land on 26: gravity, horizon and sky are worked out for each. With sound on, worlds ring once a lap, at a pitch set by their speed.

**Old Light** (`index.html`) is a scroll-driven journey back through the night sky. Looking up is looking back, so each chapter goes farther out and shows older light: from a mountaintop observatory to the first light in the universe, 13.8 billion years ago, and home again at dawn.

## Run it

```sh
pnpm install
pnpm dev        # development server
pnpm build      # type check and production build in dist/
pnpm test       # unit tests
```

Any static host can serve `dist/`; paths are relative.

## What is real

In Old Light:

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

In Near Light:

| On screen | Source |
|---|---|
| Planets | JPL [approximate elements](https://ssd.jpl.nasa.gov/planets/approx_pos.html), good from 1800 to 2050 |
| Moons | Orbits fitted to [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/), within about two degrees |
| 54,851 asteroids | [JPL Small-Body Database](https://ssd.jpl.nasa.gov/tools/sbdb_query.html), the brightest ones |
| Maps | [NOAA Science On a Sphere](https://sos.noaa.gov/catalog/datasets/) and [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, adapted). Unmapped regions show a grid |
| Relief | [MOLA](https://pds-geosciences.wustl.edu/missions/mgs/mola.html) on Mars, LOLA on the Moon, estimated from brightness elsewhere |
| Turning, sizes and gravity | IAU report on cartographic coordinates (2015) and JPL's tables |
| Eclipses and shadows | Worked out from the true positions |
| The ground after landing | Invented to suit each world (`src/solar/soils.ts`). Its rocks were modelled in Blender (`blender/rocks.py`) |

`public/data/stars.bin` and `src/data/near-stars.json` are derived from HYG and stay under CC BY-SA 4.0.

## How it fits together

| Path | Role |
|---|---|
| `src/core/` | Logic without a screen (lookback time, ephemeris, birthday star, timeline) and the engine (renderer, grading, jump streaks, sky) |
| `src/scenes/` | One `Stage` per chapter, listed in page order in `index.ts` |
| `src/solar/` | Near Light: motion, flight, clock, globes, terrain and music. `system.ts` draws it, `src/solar-system.ts` runs the page |
| `src/ui/` | Counter and spectrum, birth-year form, live numbers, sound |
| `src/site.ts` | The header and the menu. The build puts them into both pages at `<!-- site -->`; `src/site.css` dresses them |
| `index.html` | All the words. Each `.chapter` sets its scroll length; each `.beat` says when it shows |
| `tools/` | Data builders (Python) and browser checks (Node) |

To add a place to land in Near Light: describe its soil in `src/solar/soils.ts`, add its gravity there, and give its article in `solar-system.html` a `.land` button and a `.ground` block.

To add a chapter to Old Light: add a `<section class="chapter">`, add a stage at the same position in `createStages()`, add its age in `src/ui/live.ts` and its note in `src/ui/sound.ts`, and list it in `STOPS` in `src/site.ts`.

The page lowers its own resolution when frames run long, respects reduced motion, and stays readable without WebGL or when its code or first scene cannot load.

## Check it in a browser

These need Chromium (set `CHROMIUM` if it is not at `/usr/bin/chromium`).

```sh
node tools/walk.mjs http://localhost:4173/             # walks through Old Light and between the pages, and reports what breaks
node tools/explore.mjs http://localhost:4173/solar-system.html   # the same for Near Light
node tools/pace.mjs http://localhost:4173/ 1920x1080   # frame time of every chapter, or of every world
node tools/fly.mjs http://localhost:4173/solar-system.html <out_dir> saturn mars^ jupiter!   # screenshots: in orbit, landed, at its famous moment
tools/sheet.sh <out_dir> 1600x900 moon:.3 saturn:.78   # screenshots at a point in a chapter
```

## Rebuild the assets

Only needed when a source or a model changes. Install `numpy scipy pillow OpenEXR fonttools brotli` in a virtual environment; each script's header lists its inputs.

1. `tools/build_sky.py`: sky, stars, Moon and first light from the raw downloads
2. `tools/build_volumes.py`: pillars, Andromeda and the cosmic web (about a minute)
3. Bake and export from Blender, then `tools/pack_bakes.py` and `gltf-transform meshopt`

For Near Light:

1. `tools/build_worlds.py`: maps of the planets and moons
2. `tools/build_orbits.py`: moon orbits and the asteroid list
3. Run `blender/rocks.py` inside Blender 5, then `gltf-transform meshopt`
