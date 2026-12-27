# Near Light: fly through the solar system as it is right now
Objective: a second page where the visitor explores the planets, moons and small bodies freely. Branch: `feat/near-light` (on top of `feat/old-light`). Delivery: ask-on-risk (nothing pushed).
Test runner: `pnpm test` (vitest). Visual checks: `node tools/shoot.mjs`, `node tools/fly.mjs`. Stack: as in `odd/tasks/old-light.md`.

## Specs
- S1: "I also want to explore the solar system, the planets, etc"
- S2 (carried over from Old Light): "you can use threejs for 3d content and blender MCP to create the models", "It has to be stunning! jaw dropping! surprise me. Go wild :)"
- Assumption A1: "explore" means free movement, not another scripted scroll. It gets its own page, `solar-system.html`, linked both ways with Old Light.
- Assumption A2: sizes, distances and positions are true for the chosen moment. Nothing is enlarged; labels show where the worlds are.
- Assumption A3: real data where it exists (JPL orbits, NASA and NOAA maps, catalogued asteroids), credited. Regions no spacecraft has seen are shown as unmapped, not invented.
- Assumption A4: the constraints of Old Light still hold: integrated GPU, keyboard and touch, reduced motion, readable without WebGL.

## Tasks
- T1 (S1, inline): data pipeline: world maps, moon orbits, asteroids. Status: in progress.
- T2 (S1, inline): tested motion: planets, moons, rotation, flight path, time control. Status: open.
- T3 (S1 S2, inline): the sky at true scale: planets, atmospheres, rings, Sun, asteroids, orbits. Status: open.
- T4 (S1, inline): flying, choosing a world, time control, words, fallback. Status: open.
- T5 (S2, inline): landing: stand on a world and look up. Rocks modelled in Blender. Status: open.
- T6 (S1, inline): links with Old Light, sound, credits, README, browser checks, frame times. Status: open.

## Log
- L1 (2026-12-27): "I also want to explore the solar system, the planets, etc"
- Routes: all inline. Every part shares one renderer and one clock, so no writer trigger applies.
- Decision: a separate page instead of more chapters. Free flight needs the wheel and dragging, which the scroll journey already uses.
- Finding: USGS Astropedia refuses automated visits (HTTP 403). Maps come from NOAA Science On a Sphere and Solar System Scope (CC BY 4.0).
