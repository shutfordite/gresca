# Gresca status and handover

The one place to find where the work stands. Read this first in a new thread, then `docs/ROADMAP.md` for the
order and `AGENTS.md` for the rules. Repo docs are canonical; the claude.ai project docs only point here.
Updated 10 Dec 2026, round/5 (Round 5 PR), on main after #110. Only the coordinator edits this file (AGENTS.md).

## Done
| Package | PR |
|---|---|
| A1 test façade (`window.Gresca`) | #6 |
| A2 fast tests (~14 s) | #7 |
| A3 fixed 120 Hz step, seeded RNG | #8 |
| PR previews on GitHub Pages, one folder per commit | #9, #11 |
| B1 game split out of `index.html` (ADR 0001, no build step) | #12 |
| Fix: ski tracks no longer turn black | #13 |
| B3 terrain interface: layer stack, smooth physics surface | #14 |
| B2a ES modules, all state made by `createGame(env)`, CSS in `styles/` (ADR 0002) | #17 |
| Docs: AGENTS standards, roadmap, CLAUDE.md, PR template, decisions | #15, #16, #19 |
| Art spec v1.4: twist, head yaw, body pitch (board flips about its long axis), camera pitch, brake/switch/tuck poses; additive, unused by the game until S3/S4 | #18 |
| Coordinator skill (`.claude/skills/gresca-architect`) and this file | #20 |
| P0 token budget: quiet `npm test`, `tools/outline.mjs`, `docs/STYLE.md`, token rules | #22 |
| P1 docs: code map and stream ownership in `AGENTS.md`, per-folder `AGENTS.md` in `src/sim`, `src/view`, `art` | #23 |
| B2b state contracts (InputState, RiderState, SimEvent), `step() -> events` on a bus, input recording, façade per area | #24 |
| B2c world seams: the `Course` interface (ADR 0004), `RiderState.fallLine`/`downhillSide`, `AnimInput`, the course seam lint, the golden trace | #25 |
| C2 one world frame (ENU, ADR 0005): `MapFrame`, headings counter-clockwise from east, `npm run test:rotated` in CI, `test/map-view.js`. Ends the freeze | #26 |
| C3a map compiler, terrain half: `tools/map-compiler/`, `gresca-map-1` terrain file (ADR 0006), validator | #29 |
| P5 scenes (`Gresca.scene()`, `?scene=`), `RiderState` traces, `npm run shot` with Playwright (ADR 0003), per-area test scripts | #28 |
| P4 Look interface (`src/view/look/`, ADR 0007), the Hanga look as the only `HANGA` reader, look lint, `lab.html` | #30 |
| S3a body twist: the lower body follows the equipment | #32 |
| F4a bindings table and a generated Controls screen | #33 |
| F5 brake as a skid across the fall line | #34 |
| C1 polyline `Course` and `Course.fromRun` | #35 |
| D1 frame-time harness by stage, baseline, `ImageData` reuse | #37 |
| F5-cam the camera follows the direction of travel | #38 |
| P6 mechanical PR check (`tools/review/`, `PR check` workflow posting one report comment per PR) | #39 |
| S4 quick win: smoother snow on the CPU raycaster (spans shaded as gradients, relief and grain) | #40 |
| Docs: GPU renderer pulled forward as E0, S4 order | #41 |
| E0 GPU terrain renderer (three.js, ADR 0008). Accepted on the iPad (50 to 60 fps) | #42 |
| E1a GPU renderer by default (`?renderer=cpu` fallback), play link in the README | #43 |
| E1-prep ray constants (`RAY_START_M`, `RAY_SPREAD`) in `core/config.js` | #44 |
| E1b GPU renderer hardening: lost WebGL context, texture memory budget, softer corduroy | #45 |
| T1 ski tracks cut by the equipment (`track-trail.js`, the GPU ribbon) | #46 |
| M1 the play mountain (steep, big kickers), the map the game opens on; `?map=test` for the test slope (ADR 0009) | #48 |
| L1 hold to look back: `InputState.lookBack` (L1a), swipe up and hold or `B`, the camera swings uphill (L1b) | #47, #49 |
| F5-anim brake counter-rotation: the upper body stays on the fall line | #51 |
| F4b pause button, pause panel, hidden-page auto-pause, the Controls screen in game | #52 |
| C3b the course file `<id>.course.json` (ADR 0010) and `validateCourse` | #53 |
| E2 soft sun shadows from the terrain, rider and tree shadows on the GPU | #54 |
| F7 ski fakie: the head looks over the downhill-side shoulder | #56 |
| C4a map loader in `world/` (ADR 0011): terrain and course file to a world, corridor-only 2 m detail; synthetic map | #57 |
| F6 edge and carve model, no heading clamp, sim yaw counter-clockwise (golden hash `958814d0…`) | #58 |
| E3a trees as one instanced GPU mesh | #59 |
| F3-input flip input in the air (drag up/down, `W`/`S`), air hints for the first 3 jumps | #60 |
| CI: the preview comment links both maps | #61 |
| STATUS after #61, the area test scripts | #63 |
| `AnimInput` gains `edge`, `skid`, `flipRot` | #62 |
| S1 stance picker (Regular / Goofy, `gresca-stance`) | #64 |
| S2/F3 flip physics and scoring (±40° landing window) | #65 |
| S3/F3-draw the flip: `bodyPitchDeg` and the `tuck` pose | #69 |
| S1/F3-touch two-finger flips (owner, 26 Nov) | #68 |
| S3/F6-lean edge-driven lean and unweighting, from `AnimInput.edge` and `skid` | #66 |
| S4/E3b rails, flags and kickers as GPU objects; every GPU object lit by the baked sun visibility | #67 |
| STATUS after #69, X1 in the roadmap; K, a real snow park, planned in the roadmap | #70, #71 |
| X1 conflict-proofing: test areas from `// @areas` tags, golden split into sim and anim hashes, carve scenes, one property per line at the seams | #72 |
| H0 contract: `RiderState.yawRate`, `snowDepth`, `sink`; `AnimInput.sink` | #84 |
| H1–H3 handling rework (owner, 27 Nov): `terrain.powder` light and deep snow (S5); the snow contact: edge builds over half a second and is capped to what the snow holds, turn-rate inertia, kinetic skid, no slip banked as speed, momentum braking, powder sink, plough and drag (S2); the powder look: deep snow pillows, rider sunk with a snow mound, trench, plumes (S4). Merged into the stack, landed on main by #90 | #85, #88, #89, #90 |
| X2 retrospective changes: Bake map workflow, GPU smoke in CI, code map split into folder `AGENTS.md`, STATUS for the coordinator only, feel spikes, the owner loop, Debt table | #73 |
| S6 design and visual stream added (owner, 27 Nov) | #74 |
| El Tarter baked (terrain and Àliga), OpenSkiMap read feature by feature | #75, #77 |
| A course starts at its high point (`topS`) | #78 |
| **C4b** `?map=<id>` loads a real map and rides it: El Tarter / Àliga in the game, chunked load with progress, a 1000 × 2450 m paint window along the run, credits and ODbL in the menu | #79 |
| C4b follow-up: piste edge poles in the run's difficulty colour, honest loading progress (CPU load 11 s → 1.8 s) | #82 |
| V1 art spec v1.5, environment (trees, rocks, sky, Pyrenees backdrop); accepted (decision 5) | #80, #86 |
| Docs: TD time of day, G whole mountains and a lighter frame, U street plan (`docs/STREET.md`) | #81, #93, #96 |
| CV1–CV3 camera modes A classic, B chase, C high (`gresca-cam`, `?cam=`), eased switch, tap the rider or `c` to cycle. Spike #87 closed | #92, #94, #95 |
| **K0** park contract and format (ADR 0012): `Course.features` (jumps, rails as polylines) resolved to world points, course file version 2, `RiderState.grind` seg/style/balance, `AnimInput.grindStyle`, `JUMP_GRAVITY` in config. No behaviour change | #100 |
| **C4b-menu** pick Play mountain or El Tarter · Àliga in the menu (`env.openMap`), one-line credits with a Credits panel and the ODbL link | #99 |
| **G2** three.js and the map load in parallel (`core/boot-loads.js`), `modulepreload` for the whole static tree (tested to stay in step) | #102 |
| **G3** idle frames: no sim step or draw while paused, hidden or behind Controls (one still frame on resize, renderer swap or return); the menu draws for 2 s after a change. `Gresca.draws()` | #101 |
| G1-prep: the spray is reached only through `sim/particles.js` (`createSpray`, `clearSpray`, `stepSpray`, `sprayCount`, `sprayCopies`) | #98 |
| G1 spray as a fixed pool; C4b-menu credits show once; X3 one PR per round with a QA gate | #103, #104, #105 |
| **Round 1** (28 Nov): `flips` on events and trick names in `src/ui/`; the Look picks the loaded map's sun (El Tarter 110°); spray/powder fill styles cached (frame garbage measured); ski lead loop; ADR 0015 and `world/height-tiles.js` (G7a); spec v1.6 park look (K4a/V2); **K1** park shapes and the play mountain's park; **K2** world-height flight and landing impact; **K3** grind physics on polylines; spike `?spike=powder-pose`; ADR 0014 proposed (G4); the park drawn on both renderers (park-visible) | #107 |
| G4: ADR 0014 accepted (owner, 6 Dec), the CPU renderer a frozen fallback | Round 2 |
| **Round 2** (7 Dec): **G7b** the whole mountain on the GPU (ADR 0015 accepted; El Tarter GPU 40.8 → 3.7 MB, boot 13.8 → 1.4 s; rider-shadow NaN fix lights the snow; El Tarter's true 110° sun); **K4** the park drawn from spec v1.6 (jump decals with dye lines, bent rails, boxes; piste pole roles); **K5** grind poses (50-50, boardslide, lipslide, lean, wobble); **K6** grind trick names and combos; **C4c** slope classes, spike repair, cliffs eased to talus (El Tarter steepest 60° → 46°), `launchGain` gone; K-cover tests for landing and grind tunables, `railSegment` with the sim state; test-health (camera modes in one game) | Round 2 PR |
| **Round 3** (7 Dec): Shared AnimInput `grindLean`, `grindBalance`, `preload` and park scenes (`park-jump-m`, `park-rail-kink`, `park-box`); **G5** the play mountain's lift, village and finish as GPU meshes, no colour map or canvas in GPU mode (play mountain GPU 13.65 → 4.02 MB); S5 corridor tiles built at load (311 tiles, 1.5 MB; no builds while riding); S3 grind lean from `AnimInput`, the preload crouch, `RA.update` garbage 8.1 → 0.9 KB a frame; S2 spike `?spike=ollie` / `ollie2` (hold to preload); TH3 test-health (`scenes` 17 → 7 s, `src/ui` branches back to 97%) | Round 3 PR |
| **Round 4** (8 Dec): ollie A is the jump (hold to crouch, a bigger pop; a tap as before) with tests; `CRASH_IMPACT` 26 → 15 m/s (about 7.5 m onto the flat); the approach crouch before park jumps; `edge.js` switch sign held at rest (rotated golden within 7e-11); deep powder pose B always on; spike flags gone from boot; scenes `powder-deep`, `powder-deep-ski`, `park-rail-second-seg`, `behind-tree`, park scenes picked by kind; the play mountain's finish run at 32–33° along the course (was 22°); **G6** the rider and spray drawn in the WebGL scene (one drawn canvas, trees hide the rider, the tap box rises in a jump); TH4 test-health (suite 109.7 → 96.9 s) | #110 |
| **Round 5** (10 Dec): **G8** the real-map load in a module worker (ADR 0017: `env.createWorker`, `core/worker-call.js`, `src/workers/world.js`; validate, heights and course off the main thread, the world rebuilt from MapData in about 10 ms; El Tarter boot to menu 1.9 → 1.3 s desktop), `DEFAULT_COURSE` lazy; **F1** the rider drawn at true scale with the world in every camera mode (was 0.55; `RIDER_SCALE` gone), ratio test; poses: ski flip tuck from behind, ski brake legs, board brake (`brakeHeel`); `landingLoss` pinned with `MAX_LOSS`, rotated tolerance back to 1e-9; `env.spike` for input spikes; spike `?spike=analog` / `analog2` (analog2 picked); TH5 (`camera` 9.6 → 5.8 s) | Round 5 PR |

## In progress
Round 5 PR, waiting on the owner's merge. Its verdicts are decided (`docs/ROADMAP.md`, "Decisions (coordinator, 10 Dec,
Round 5)").

## Next, in order
- **Round 6 test-health (QA, TH6):** `analog-steer` and `rider-scale` one game per spike or camera mode, `full`
  computed once, same assertions and bounds (about 5.5 s saved; Round 5 grew the suite 6.6%). If the analog flag goes
  first, TH6 takes `scenes` (8.7 s) instead.
- S1: `analog2` becomes the touch steer (decision 2, Round 5): tests, the flag removed.
- S4: **G8**, the bakes: the GPU detail texture (0.2–0.95 s), tile bakes and minimap paint in the world worker (ADR
  0017, "What S4 does"); then V1's environment look in game; E4; measure G6's texture upload on the iPad.
- S5: the play mountain's build (1.3–1.6 s, the largest boot task) through the world worker (with a Shared change in
  `app.js`'s map choice); then **TD0** sun from time and place (ADR 0013).
- Shared: a `tuck-ski` scene holding a small `flipRot` (about 0.2), so the flip tuck has a link.
- U (street) after TD0.

## Waiting on the owner
Nothing. On 8 Dec the owner picked ollie A and handed the other verdicts to the coordinator until the end of the
roadmap (`docs/ROADMAP.md`, "Decisions 8 Dec"); the owner gives overall feedback then. One-tap jobs still go here.

## Debt
Known issues and review notes left for later. Each stream's next package clears one of its rows or says why not in
its PR; the coordinator adds rows from reviews and raises any row older than a week in the try list.

| Item | Stream | From | Trigger |
|---|---|---|---|
| A few very slow frames in Chrome (mean about 6× the median). G6 removed the full-screen 2D layer; the rider's texture upload now costs about 0.7 ms a frame in software WebGL, allocation about 90 KB a frame (mostly the rider projection) | S4 | D1 #37, #103, Round 1, Round 4 G6 | re-measure on the iPad with `?fps=1` |
| Scenes `ride-board` and `ride-ski` never ride straight (scene inputs merge step to step, so "straight" still turns); fixing it changes their shots | S4 | X1 | next S4 package |
| The spec's `projectRider` closures still allocate per frame (S3's `RA.update` is down to about 0.9 KB a frame, Round 3) | S6 | #66, Round 1, Round 3 | next spec version |
| C2 leftovers: `START_HEADING`/`MENU_HEADING` grid headings on the procedural maps; minimap in grid orientation; on real maps the GPU minimap is painted from the terrain in the run's frame since G7b, north-up is one line (owner's call) | S5, S1 | #26 | G7 (the paint window goes) |
| The view keeps the spec's clockwise sign for `pathTurn` and `riderYaw` (#58); tidy it | S3 | #58 | optional |
| The design canvas copy of the art spec (claude.ai "Gresca Rider Style Prototypes") must be re-synced after every spec version | S6 | #18 | each spec version |
| Analog steer on touch: spike `analog2` picked (Round 5); until S1 makes it the default, touch sends 0 or 1 | S1 | #88, Round 5 | Round 6 S1 |
| Golden and `events.test.js` autopilots aim 8 m ahead with bang-bang steering, tuned to H2's edge rate: a sensitivity change can send them off the piste again. A proportional pilot would make them robust | S5 (tools), S2 | #88 | next feel change to `edgeRate` or `yawLag` |
| Brake travel in `brake.test.js` is measured only while faster than 5 m/s (the 16 m stop crosses the test slope's bending fall line) | S2 | #88 | if the brake is retuned |
| Real snow data: `terrain.powder` is a shape model (hollows, ridges, steepness, patches); a snow-depth raster at bake time could replace it through `Terrain.create({ powder })` | S5 | #85 | after C4b |
| `course.test.js` fall-line check moved to world metres (`g.raw`): through the map view, grid rounding of 1e-13 m swung it 1.3e-12 rad on a nearly level spot. Other map-view checks with 1e-12 tolerances may be as fragile | Shared (`test/map-view.js`) | #88 | next map-view change |
| Real maps: lifts, village and finish line aren't painted; the start heading is the window's start-to-finish direction, not the run's first bend | S4, S2 | #79 | G5; with C4c |
| Camera modes: `horizonFrac` per mode is the spike's, not tuned; `Gresca.config.camBack` is mode A's. Since F1 the rider is 15% of the screen height in A, 8.6% in B, 10% in C | S4 | #94, Round 5 | next camera package |
| Park: the mega ramp lands at 6.6 m/s (under the 7 m/s soft limit) and L/XL landing slopes are within about 18° of the descent angle, held by the landing-height cap of 10 in `core/contracts.js` | Shared, S5 | Round 1 K1 | K-tuning after the park ride |
| `MAP_ID` in `core/config.js` is only the Look's fallback map id (`view/look/hanga.js`, no map or an unlisted one); move the fallback into the Look and drop it | S4, Shared | Round 1, Round 4 | next S4 package |
| The map picker is a frozen catalog in `src/ui/map-catalog.js` | S1 | #99 | U (map search) |
| C4c's talus easing stops after 24 passes (a tall sheer wall only partly eases); slope rules add about 0.2–0.5 s to El Tarter's load | S5 | Round 2 C4c | G8 |
| G7b: the relief sign is pinned only by a GLSL regex; `tile-textures.js` 57% covered (GPU-only, relies on CI `gl-smoke`) | S4 | Round 2 QA | next S4 package |
| K4 left: no corduroy on jumps, no rail drop shadows, dye `shade` roles unused, the mega ramp's gap unpainted, box depth 0.2 m (not in the spec); the park mesh builds in about 0.4 s at boot (Node) | S4, S6 | Round 2 K4 | after the park-look verdict |
| K5 left: slide poses live in the animation layer, not the spec (S6 could version them); the lipslide differs subtly from the boardslide | S3, S6 | Round 2 K5 | after the pose verdict |
| G5 dropped the painted rail and house shadows (rails' drop shadows are also a K4 row) | S4 | Round 3 G5 | after the landmark verdict |
| G6: the rider's quad sits 3 m nearer the camera (`DEPTH_BIAS_M`), so a tree or rail less than 3 m in front of the rider doesn't hide it; `gl/rider-sprite.js` and `gl/spray-mesh.js` about 55% covered in Node (GPU-only, `gl-smoke`) | S4 | Round 4 G6 | if it shows on the iPad |
| Test files over 5 s: `scenes` (8.7 s), `analog-steer` (6.0 s), `camera` (5.8 s after TH5), `features`, `idle-frames`, `camera-follows-mode`, `timestep`; the suite grew 6.6% in Round 5 (107.7 → 114.8 s) | QA | Round 4 QA, Round 5 QA | TH6, one per test-health package |
| `camera.test.js` "keeps the rider in view" passes under every look-back mutation: it can't fail from the swing | QA | Round 5 TH5 | next camera test change |
| `map-data.test.js` compares the worker path with `loadMap`, which now goes through the same `worldFromMapData`: it proves the posting, not that the split loader matches the old one (a 1 mm tree shift goes unseen); pin a few values from main | S5 | Round 5 QA | next S5 package |
| `view/touch-box.js` keeps its own `RIDER_HEIGHT_M` 1.9 m; F1 made 1.76 m the one rider height | S4 | Round 5 QA | next S4 package |
| `world/course.js` line 112 is over 120 characters; `test/map-pair.js` duplicates the map-loader test fixture | S5 | Round 5 G8 | next S5 package |
| S3's pose before/after images are CPU crops; the GPU look of the three poses is unchecked | S3 | Round 5 | after the tuck scene |

`?rot=<deg>` places the procedural map rotated (debug).

## Decisions on record
In `docs/ROADMAP.md` ("Decisions"), ADRs 0001, 0002, 0004 and 0005 (0003 is reserved for Playwright), and `docs/REAL-WORLD-DATA.md` (R1–R6). **D0**
(runtime fetching) stays open; until the owner decides, C4 follows the recommendation in `docs/REAL-WORLD-DATA.md`:
nothing third-party is fetched at runtime, and the game loads only baked files from its own `maps/` folder or a file
the player picks. Decide with El Tarter's real file size and frame times once it rides.

## How the work is run
The coordinator skill (`.claude/skills/gresca-architect/SKILL.md`) holds the method: briefing agents, feel spikes,
reviewing stream branches, and the round PR (X3): stream agents push branches and open no PRs; once every stream in
the round has finished, the coordinator joins them into one PR, `Round <n>: …`, that says what changed and what to
test on the iPad, so the owner tests one preview and merges one PR. Before that PR opens, the QA agent
(`.claude/skills/gresca-qa/SKILL.md`) gates the round against `docs/QUALITY.md`: suite time, coverage, missing tests
and overtesting. Only the coordinator edits this file, in its own
commit on the round branch. Retrospectives: `docs/RETROSPECTIVES.md`.
