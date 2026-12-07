# Gresca status and handover

The one place to find where the work stands. Read this first in a new thread, then `docs/ROADMAP.md` for the
order and `AGENTS.md` for the rules. Repo docs are canonical; the claude.ai project docs only point here.
Updated 7 Dec 2026, round/3 (Round 3 PR), on main after #108. Only the coordinator edits this file (AGENTS.md).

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

## In progress
Round 3 PR, waiting on the owner's iPad session and merge. Round 1 and 2 verdicts are still open too (rows below).

## Next, in order
- **Round 4 test-health (QA, TH4):** `air-controls.test.js` one game per describe with `place()` or a reset between
  cases (the two 4-case loops too), every assertion kept; then `tap-rider`, `camera-follows-mode` look-back in two
  modes, `timestep` at 30 and 144 fps.
- S2: the ollie preload for real once the owner picks A, B or neither (tests then); K-tuning after the owner rides the
  park (pitch, `CRASH_IMPACT`, balance drift); the approach crouch before park jumps (`AnimInput.approach` reads only
  `course.kickers`).
- S3: the deep powder pose for real once the owner picks A or B; K5 pose changes and the preload crouch depth from
  the owner's verdict.
- S4: **G6** the rider and spray on the GPU; **G8** bakes in a worker (S4, S5; C4c's slope rules go there too); V1's
  environment look in game; F1 rider scale per camera mode; E4; the G5 landmarks from the owner's verdict.
- S5: the play mountain's finish run measures about 22° along the course centreline (designed 33°; the steep ground
  is 23–47 m off the run): check against the park ride and the "looks flat" feedback.
- TD (time of day) after K; U (street) after K, G7 and TD0.

## Waiting on the owner
Verdicts and one-tap jobs only; everything else is the agents'. The coordinator raises these in the daily try list.

| What | How | Since |
|---|---|---|
| **Handling feel** (H2): the 27 Nov feedback said steering is too sensitive (before H2 landed). Still? Is the brake's stopping distance right? | Ride the main preview. One number per answer: `RIGS.*.edgeRate` (sensitivity), `BRAKE.SKID_DECEL` (stop) | 27 Nov |
| **Powder look** (H3): do light and deep powder read as different snow; the sunk rider and the plume? | Same ride, off the piste | 27 Nov |
| **Àliga as a ride** (C4b, #79, #82, #102): speed, the view from the start, load time (now in parallel); do the edge poles make it easy to follow (20 m apart)? | Main preview: pick El Tarter · Àliga in the menu | 27 Nov |
| **Map picker** (#99): does it read well; is one-tap Credits OK? Pause, rotate and app-switch keep the frozen frame (#101)? | Main preview | 27 Nov |
| **Camera modes** (CV2, CV3): do B and C frame well; is the rider tap easy to hit with no accidental switches? Which mode is the default? | Main preview, tap the rider | 27 Nov |
| **The park** (K1–K3, Round 1): the gentle park pitch (3–13°, steep finish only; owner chose "ride it as built first"); jumps land soft at their run-in speed?; hard landings' speed cost and `CRASH_IMPACT` (26 m/s now, about a 22 m drop to flat; proposal 15); grind balance drift and drop-off (a held steer drops you in about 1 s); rails and boxes still drawn plain until K4 | Round 1 preview, ride the play mountain top to bottom | 28 Nov |
| **El Tarter's dawn light** (decision 6, Round 1): sun and shadows from 110° | Round 1 preview, El Tarter · Àliga | 28 Nov |
| **Park palette** (spec v1.6, K4a): lip and knuckle lines, takeoff and landing snow, box colours, the deeper yellow pole | The board `docs/art/v1.6/park.png` on `round/1` | 28 Nov |
| **Deep powder pose** (spike, Round 1): A `?spike=powder-pose` or B `?spike=powder-pose2`, or neither | Round 1 preview, slow through deep off-piste snow | 28 Nov |
| **Trick name wording**: "Double front flip" (kept) or "Double frontflip" | Round 1 preview, land a flip | 28 Nov |
| **El Tarter whole** (G7b, Round 2): ride off the run in any direction; smooth, no hitches far off-piste? fps against main (headless software GL measured about 15% slower frames; the iPad decides). The snow is now sunlit | Round 2 preview, `?map=el-tarter` | 7 Dec |
| **Park look in game** (K4, Round 2): the warm takeoff tint, sidewall darkness, dye line widths, rails and boxes, the deeper yellow pole | Round 2 preview, play mountain | 7 Dec |
| **Grind poses** (K5, Round 2): 50-50, boardslide and lipslide (board and skis), the wobble before a drop | Round 2 preview, the jib | 7 Dec |
| **Grind names** (K6, Round 2): ski names "Straight slide", "Frontside slide", "Blindside slide"; boxes read like rails (no "Box" prefix) | Round 2 preview | 7 Dec |
| **Ollie preload** (S2 spike, Round 3): A `?spike=ollie` (full in 0.35 s) or B `?spike=ollie2` (0.6 s), or neither; a tap stays today's ollie. In B a medium hold pops a little under a tap. Is the crouch (0.12 m) deep enough? | Round 3 preview, hold jump on flat snow and into a park lip | 7 Dec |
| **Landmarks on the GPU** (G5, Round 3): the finish arch and banner, the village houses (plain boxes from the run), the lift. The painted rail and house shadows, tree-crown discs and the "PAS DE LA CASA" label are gone: bring the label back? | Round 3 preview, play mountain to the finish | 7 Dec |

## Debt
Known issues and review notes left for later. Each stream's next package clears one of its rows or says why not in
its PR; the coordinator adds rows from reviews and raises any row older than a week in the try list.

| Item | Stream | From | Trigger |
|---|---|---|---|
| A few very slow frames in Chrome (mean about 6× the median). Round 1 measured about 87 KB a frame on the GPU path (mostly the rider projection) and 377 KB on the CPU path: the gap is Chrome's 2D canvas queue, not garbage collection | S4 | D1 #37, #103, Round 1 | G6 (one canvas); re-measure on the iPad |
| F1 rider scale: one scale for the rider, flags, rails and trees, with the ratio test from the feedback plan (folded into E1/E3 and never closed) | S4 | 20 Nov plan | after the camera-mode verdict (decision 7), per mode if needed |
| Scenes `ride-board` and `ride-ski` never ride straight (scene inputs merge step to step, so "straight" still turns); fixing it changes their shots | S4 | X1 | next S4 package |
| Pose tuning: ski tuck reads as a blob from behind, ski brake legs look short, board toe-side brake looks like kneeling at yaw 90 | S3 | #69, #51 | K5 or sooner |
| The spec's `projectRider` closures still allocate per frame (S3's `RA.update` is down to about 0.9 KB a frame, Round 3) | S6 | #66, Round 1, Round 3 | next spec version |
| C2 leftovers: `START_HEADING`/`MENU_HEADING` grid headings on the procedural maps; minimap in grid orientation; on real maps the GPU minimap is painted from the terrain in the run's frame since G7b, north-up is one line (owner's call) | S5, S1 | #26 | G7 (the paint window goes) |
| The view keeps the spec's clockwise sign for `pathTurn` and `riderYaw` (#58); tidy it | S3 | #58 | optional |
| The design canvas copy of the art spec (claude.ai "Gresca Rider Style Prototypes") must be re-synced after every spec version | S6 | #18 | each spec version |
| Deep powder pose: a spike (`?spike=powder-pose`, `powder-pose2`) waits on the owner's pick; no scene has deep powder for shots | S3, Shared (`scenes.js`) | #84, Round 1 | after the verdict |
| Analog steer on touch: the edge now builds with the steer held, but touch sends 0 or 1, so a light touch can't ask for a gentle edge | S1 | #88 | after the handling verdict |
| Golden and `events.test.js` autopilots aim 8 m ahead with bang-bang steering, tuned to H2's edge rate: a sensitivity change can send them off the piste again. A proportional pilot would make them robust | S5 (tools), S2 | #88 | next feel change to `edgeRate` or `yawLag` |
| `rotated.test.js` tolerance raised from 1e-9 to 1e-8 (turn-rate inertia grows rounding faster); a more stable comparison (shorter run, or s/d at checkpoints) could restore 1e-9 | S2 | #88 | next sim package |
| Brake travel in `brake.test.js` is measured only while faster than 5 m/s (the 16 m stop crosses the test slope's bending fall line) | S2 | #88 | if the brake is retuned |
| Real snow data: `terrain.powder` is a shape model (hollows, ridges, steepness, patches); a snow-depth raster at bake time could replace it through `Terrain.create({ powder })` | S5 | #85 | after C4b |
| `course.test.js` fall-line check moved to world metres (`g.raw`): through the map view, grid rounding of 1e-13 m swung it 1.3e-12 rad on a nearly level spot. Other map-view checks with 1e-12 tolerances may be as fragile | Shared (`test/map-view.js`) | #88 | next map-view change |
| Real maps: lifts, village and finish line aren't painted; the start heading is the window's start-to-finish direction, not the run's first bend | S4, S2 | #79 | G5; with C4c |
| Camera modes: `horizonFrac` per mode is the spike's, not tuned; the rider draws smaller in B and C; `Gresca.config.camBack` is mode A's | S4 | #94 | F1 |
| The rider tap box is estimated from the camera (boots to 1.9 m), so it stays at the boots in a jump | S1, S4 | #95 | G6 |
| Park: the mega ramp lands at 6.6 m/s (under the 7 m/s soft limit) and L/XL landing slopes are within about 18° of the descent angle, held by the landing-height cap of 10 in `core/contracts.js` | Shared, S5 | Round 1 K1 | K-tuning after the park ride |
| `MAP_ID` in `core/config.js` may be redundant now the Look takes the map id from the world | Shared | Round 1 | next config change |
| The map picker is a frozen catalog in `src/ui/map-catalog.js` | S1 | #99 | U (map search) |
| C4c's talus easing stops after 24 passes (a tall sheer wall only partly eases); slope rules add about 0.2–0.5 s to El Tarter's load | S5 | Round 2 C4c | G8 |
| G7b: the relief sign is pinned only by a GLSL regex; `tile-textures.js` 57% covered (GPU-only, relies on CI `gl-smoke`) | S4 | Round 2 QA | next S4 package |
| K4 left: no corduroy on jumps, no rail drop shadows, dye `shade` roles unused, the mega ramp's gap unpainted, box depth 0.2 m (not in the spec); the park mesh builds in about 0.4 s at boot (Node) | S4, S6 | Round 2 K4 | after the park-look verdict |
| K5 left: the ski tuck from behind; slide poses live in the animation layer, not the spec (S6 could version them); the lipslide differs subtly from the boardslide | S3, S6 | Round 2 K5 | after the pose verdict |
| The ollie spike is untested by design; `src/sim` lines 100 → 99%, branches 98 → 97% | S2 | Round 3 QA | the spike verdict |
| `scenes.js`: no scene places the rider past a rail's first segment (lines 115–116 uncovered); park scenes pick features by index (jump 4, rail 4, rail 2): check the kind instead | Shared, S5 | Round 3 | next scenes change |
| `park-mesh.js` re-exports `LANDMARK` and two other names only for a test | S4 | Round 3 QA | next S4 package |
| G5 dropped the painted rail and house shadows (rails' drop shadows are also a K4 row) | S4 | Round 3 G5 | after the landmark verdict |
| `src/ui/trick-names.js` has a stray duplicate comment line | S1 | Round 3 TH3 | next S1 package |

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
