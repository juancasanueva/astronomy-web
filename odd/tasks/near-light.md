# Near Light: fly through the solar system as it is right now
Objective: a second page where the visitor explores the planets, moons and small bodies freely. Branch: `feat/near-light` (on top of `feat/old-light`). Delivery: ask-on-risk (nothing pushed).
Test runner: `pnpm test` (vitest). Visual checks: `node tools/explore.mjs`, `node tools/fly.mjs`, `node tools/pace.mjs`. Stack: as in `odd/tasks/old-light.md`.

## Specs
- S1: "I also want to explore the solar system, the planets, etc"
- S2 (carried over from Old Light): "you can use threejs for 3d content and blender MCP to create the models", "It has to be stunning! jaw dropping! surprise me. Go wild :)"
- Assumption A1: "explore" means free movement, not another scripted scroll. It gets its own page, `solar-system.html`, linked both ways with Old Light.
- Assumption A2: sizes, distances and positions are true for the chosen moment. Nothing is enlarged; labels show where the worlds are.
- Assumption A3: real data where it exists (JPL orbits, NASA and NOAA maps, catalogued asteroids), credited. Regions no spacecraft has seen are shown as unmapped, not invented.
- Assumption A4: the constraints of Old Light still hold: integrated GPU, keyboard and touch, reduced motion, readable without WebGL.

## Tasks
- [x] T1 (S1, inline): data pipeline: world maps, moon orbits, asteroids. Commits `2912b89`, `e6c3f3d` (four maps were turned).
- [x] T2 (S1, inline): tested motion: planets, moons, rotation, flight path, time control. Commits `3b002d9`, `0b99ff3`.
- [x] T3 (S1 S2, inline): the sky at true scale: planets, atmospheres, rings, Sun, asteroids, orbits. Commits `96c5ee1` (shaders shared with Old Light), `80ab0b7`.
- [x] T4 (S1, inline): flying, choosing a world, time control, famous moments, words, fallback. Commits `0ec7229`, `0072a70`.
- [x] T5 (S2, inline): landing on 26 worlds, looking up and jumping. Rocks modelled in Blender. Commits `8ffe49b`, `548412a`, `fa8617e`, `5191087`.
- [x] T6 (S1, inline): links with Old Light, music, credits, README, browser checks, frame times. Commits `ad294e7`, `b6aeaa3`.
- [x] T7 (S1 A2 A4, inline): correct what the independent verifier found. Commit `05c9509`. RED/GREEN: three new unit tests and eleven new browser checks fail on `00a5ad3` and pass now.

## Log
- L1 (2026-12-27): "I also want to explore the solar system, the planets, etc"
- Routes: all inline. Every part shares one renderer and one clock, so no writer trigger applies.
- Decision: a separate page instead of more chapters. Free flight needs the wheel and dragging, which the scroll journey already uses.
- Finding: USGS Astropedia refuses automated visits (HTTP 403). Maps come from NOAA Science On a Sphere and Solar System Scope (CC BY 4.0).
- Finding (T1): the source maps of Mercury, Triton, Ariel and Umbriel had another centre longitude (0, 180, 180 and 270). Found by laying named landmarks over every map; the rest were right.
- Finding (T5): seen from Mars the Sun is 6 pixels wide and made of 49,000 triangles. Edge-on slivers got wild depths and shone through the ground after sunset. The disc now has one depth.
- Finding (T5): `.js .solar main::before` switched off the dark backing behind the words, which are the `main` element. Fixed for orbit and ground.
- Finding (T6): one map that could not load dropped the whole page to text. Now that world shows its average colour, and the next visit asks for the map again.
- Decision (T5): slopes of invented mountains were measured (99 in 100 below about 50 degrees) after the first ones looked like fairy-tale towers.
- Decision (T5): a jump follows the page's clock when time runs faster, but always lasts six seconds, because one on Phobos takes 19 minutes.
- Decision (T6): worlds ring once a lap with a pitch proportional to their average speed, after Kepler. Io, Europa and Ganymede are heard in their 4:2:1 rhythm, a major third apart.
- Checks at `5191087`: 125 unit tests pass; `tsc` and the production build pass; `tools/explore.mjs` and `tools/walk.mjs` report "all good" against the production build; every one of the 26 landings was looked at. Firefox 17 ms a frame. Frame times at 1920x1080 on the integrated chip: 6 to 19 ms in orbit, 13 to 21 ms on the ground.
- Not checked: a real phone (only its size and touch events), Safari.
- Review assessment a32cf07..`b6aeaa3`: medium, `review_due: false` (`under_budget`). No review started.
- Risk: item 3. `src/ui/sound.ts`, `src/core/assets.ts`, `src/shaders/sun.ts` and `src/style.css` also serve Old Light, so an independent verifier follows.
- Independent verification of `00a5ad3` against `00b3b67`: Old Light shows no regression (same audio calls for the same inputs, same shaders, same result when files are missing). Near Light had three blockers: a year could not be typed, two landings in a row could mix their grounds, and cards were cut off on short screens. S2, A1, A2 and A3 met; S1 and A4 were not until T7.
- Finding (T7): browsers fire `change` on a date box at every key, with years such as 0001. Resetting the box there makes typing impossible.
- Finding (T7): two orders sent to one worker were both answered by its next message. Every order now has its own worker, and an order whose map arrives late is dropped.
- Corrections of fact (T7): Umbriel's gravity (0.025 g), Deimos' gravity (0.0025 m/s2, so a jump lifts you 2.5 km for 63 minutes), and Titania's canyon only may have opened as water froze.
- Checks at `05c9509`: 179 unit tests pass; `tsc` and the production build pass; `tools/walk.mjs` and every part of `tools/explore.mjs` pass against the production build. Typing a date also works in Firefox. The fixes were checked again by their author, not by the verifier.
- Review assessment a32cf07..`05c9509`: medium, `review_due: false` (`under_budget`). No review started.
- Risk of T7: none. It touches only files that Near Light uses alone.
