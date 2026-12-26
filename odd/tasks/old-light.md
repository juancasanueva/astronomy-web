# Old Light: scroll-driven astronomy site
Objective: a stunning astronomy web page. Branch: `feat/old-light`. Delivery: ask-on-risk (nothing pushed).
Test runner: `pnpm test` (vitest). Visual checks: `node tools/shoot.mjs`. Stack: Vite, TypeScript, three.js, Blender (via MCP).

## Specs
- S1: "Lets do a web page about astronomy"
- S2: "you can use threejs for 3d content and blender MCP to create the models"
- S3: "It has to be stunning! jaw dropping! surprise me. Go wild :)"
- Assumption A1: concept is "looking out is looking back". Scrolling travels outward from an observatory to the first light; a counter shows how old the light is.
- Assumption A2: real data wherever it exists (stars, Milky Way, Moon relief, CMB, tonight's distances), credited on the page.
- Assumption A3: it must run on an integrated GPU (adaptive resolution), work by keyboard and touch, respect reduced motion, and stay readable without WebGL.

## Tasks
- T1 (S1, inline): tested logic: chapters, lookback counter, ephemeris, birthday star. Status: done, c777c88. RED seen first (modules missing; later `unmakingAge`), GREEN 33/33.
- T2 (S2, inline): data pipeline: sky, stars, Moon, CMB, nebula volume, galaxy, cosmic web. Status: done, d6366be.
- T3 (S2, inline): Blender models: observatory (baked light), Voyager 1, ring ice. Status: done, fc4eb41.
- T4 (S1 S3, inline): engine: renderer, post, warp, scroll timeline, HUD. Status: done, e6ba2cc and 6790e0d.
- T5 (S3, inline): scenes: observatory, Moon, Sun, Saturn, Voyager, plate, pillars, black hole, Andromeda, unmaking, first light, dawn. Status: done, d4e4ac1 and ecbc9b3.
- T6 (S1 S3, inline): copy, sound, responsive, reduced motion, fallback, README. Status: done, 6790e0d and 725033f.
- T7 (S1-S3, inline): visual review of every stop on desktop and mobile, frame-time check, build. Status: done, evidence below.

## Log
- L1 (2026-12-26): "Lets do a web page about astronomy, you can use threejs for 3d content and blender MCP to create the models. It has to be stunning! jaw dropping! surprise me. Go wild :)"
- L2 (2026-12-26): "continue"
- Routes: all inline. The scenes share one look and one engine, so no writer trigger applies.
- Evidence: Voyager 1 passed one light-day from Earth on 2026-11-18 (NASA news release).
- Constraint: Blender MCP runs in safe mode (bpy, bmesh, mathutils only), so numeric data is computed with system Python in `tools/`.
- Decision: the cosmic web is a real particle-mesh simulation (128 cubed particles, 160 cubed mesh). Gas maps at three epochs plus particle displacements let the scroll run it backwards.
- Decision: the counter in the "Before galaxies" chapter follows a table matched to the lines on screen, because a plain curve showed 800 million years under "there is no Earth".
- Finding: Lightning CSS folds `translate: none` into `transform` when both share a rule, which broke the fallback only in production builds.
- Checks on the production build: `node tools/walk.mjs` all good (19 checks: jumps, deep link, birthday form, sound state, reduced motion, no WebGL, no console errors). `pnpm test` 33/33. `tsc --noEmit` clean.
- Frame time at 1920x1080 on an AMD Radeon 860M (`tools/pace.mjs`): 6 to 18 ms per frame across all chapters, on the final build.
- Not checked: Safari and physical phones; the sound was exercised but not listened to. Firefox was checked later, see below.
- Size: about 5,900 lines including generated data and the lockfile. Delivery is ask-on-risk and nothing is pushed.
- L3 (2026-12-26): "1" (granted the native review of the page-level range, ecbc9b3..ccabe46).
- Review finding, fixed: when the first scene failed to load, the text fallback showed but the wheel and its links did nothing, because Lenis and the link handler waited for a loop that never started. They are now shut down on that path. RED: two new checks in `tools/walk.mjs` failed. GREEN: 21/21 on development and production builds, `pnpm test` 33/33, `tsc --noEmit` clean.
- Review outcome: approved after that one correction (45a564e) and acknowledged. Commits c777c88..ecbc9b3 were not reviewed by the tool, because the whole branch exceeds its size limit.
- Follow-up fixes from the review's non-blocking notes:
  - The counter jumped between "First light" and "Home", and also between Andromeda and "Before galaxies". Its rules are now the tested `chapterAge` (87efb68).
  - Durations could read "1 hour 60 min". `spokenDuration` rounds before splitting (87efb68).
  - A failed script, a first scene that takes over a minute, or a failed star list now shows the text or a message. The audio engine rests while the sound is off, and `tools/sheet.sh` reports failed shots.
- Checks after the fixes: RED seen for each one. GREEN: `pnpm test` 51/51, `tools/walk.mjs` 25/25 on development and production builds, `tsc --noEmit` clean.
- L4 (2026-12-26): "1" (granted the native review of the follow-up fixes, 45a564e..a32cf07). Outcome: approved without a correction and acknowledged.
- From its notes: `tools/walk.mjs` now checks that the text is visible in each fallback, and that searching again works once the star list can load. The stylesheet is linked from `index.html`, so the fallback also works on the development server when the code cannot load.
- Firefox (headless, production build): all 12 chapters render without errors, and the birthday search recovers after a failed download.
- Checks: `tools/walk.mjs` 27/27 on development and production builds, `pnpm test` 51/51, `tsc --noEmit` clean.
