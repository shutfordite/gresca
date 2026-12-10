# Quality standard

The bar every round has to clear. The QA agent (`.claude/skills/gresca-qa/SKILL.md`) checks each round against it
before the round PR opens, and its verdict gates the round: **BLOCK** items are fixed or the package is taken out of
the round. The coordinator owns this file; the QA agent adds a row to **Trend** each round.

Measure with `npm run test:quality` (the suite with coverage: slowest files and tests, coverage per `src/` folder and
the least covered files) and `npm run test:times` (times only, faster).

## 1. A good test
- **Fails without the change.** New behaviour comes with a test that fails on `main`; a bug fix with one that
  reproduces the bug. A test that can't fail (asserts what it just set, or only that nothing threw) doesn't count.
- **Checks behaviour, not wiring.** Through the façade or a module's public functions, with the numbers a player
  would notice (metres, seconds, radians) and a tolerance whose reason is in a comment.
- **One reason to fail.** Its name says the behaviour; when it fails, the message says what was expected and what
  came out.
- **Deterministic.** Fixed seeds and `dt`, no timers, no network, no wall clock. The same result on the rotated
  map runs (`npm run test:rotated`) where coordinates or headings are involved.
- **As cheap as it can be.** The shortest ride, the fewest frames and the fewest `load()` calls that still show the
  behaviour. A module test beats a whole-game test when the module is the thing under test.

## 2. Coverage
- `src/` lines at least **95%**, branches at least **92%** overall, and no `src/` folder lower than the previous
  round without a reason in the QA report.
- A new `src/` file arrives with at least **90%** of its lines covered. Exempt: the GPU code in `src/view/gl/` that
  only runs with WebGL (`gl-renderer.js` and friends): it is covered by `npm run smoke:gl` (CI `gl-smoke`), and the
  QA report says so instead.
- Coverage is a floor, not the goal. The QA agent looks for **behaviour** with no test even where lines are covered:
  every `SimEvent` asserted by name, every tunable in `src/core/config.js` exercised by a test that would notice it
  changing, every owner decision in `docs/ROADMAP.md` ("Decisions") pinned by a test where it can be, every
  "Do not break" item in `AGENTS.md` pinned, and every error path of a map or file loader.

## 3. Overtesting and suite speed
The suite is the gate every agent runs before every commit, so its time is paid many times a day.
- **Budget:** `npm run test:times` summed time at most **120 s** (baseline 116.6 s, 27 Nov), target **90 s**. A round
  that adds more than **5%** has to pay for it, either in the same round or as the next round's test-health package.
- **A test over 1 s** (marked "slow" by `test:times`) needs a one-line comment saying why it can't be shorter. A
  **file over 5 s** is reviewed every round until it is under.
- **Overtesting**, which the QA agent proposes trimming:
  - the same behaviour asserted again through a slower path (a whole ride where a module call shows it);
  - loops over every mode, frame rate or pose where two cases show the rule and the rest add only time;
  - long rides or many frames where a short one settles the same number;
  - a fresh `load()` per case where one game and a reset would do;
  - exact numbers captured from a run ("as before the change") that break on any unrelated tuning, where a property
    (bounded, monotonic, symmetric) says what matters.
- **Trimming rule.** A redundant test is removed or shortened only in a QA test-health package, named in the round
  PR, and the PR lists for each removed assertion the test that still covers that behaviour. That is the only
  exception to "never delete an assertion" (`AGENTS.md`), and it never loosens a number or a tolerance.

## 4. Code (what the QA agent checks beyond the architecture review)
- The rules in `AGENTS.md` ("Code rules", "Style") hold across the round, not just per package: no new module
  state, no per-frame allocation in hot loops, colours through the Look, the layers.
- No dead code: an export nothing imports, a tunable nothing reads, a flag no one sets (spikes are removed in the
  round after their verdict).
- Debt rows in `docs/STATUS.md` older than a week are named in the QA report.
- Docs that a round's change made wrong (the code maps, `docs/ARCHITECTURE.md`) are BLOCK.

## 5. Verdicts
- **PASS:** the round meets the standard.
- **PASS WITH NOTES:** it meets the floor; the notes become Debt rows or the next round's test-health package.
- **BLOCK:** one or more of:
  - a weakened, skipped or deleted assertion outside a test-health package;
  - new behaviour or a bug fix with no test that fails without it;
  - coverage under the floor (section 2) without an exemption;
  - suite summed time over budget (section 3) with no paying package planned;
  - a flaky test (different results on two runs, or on the rotated runs);
  - docs made wrong by the round.
  A BLOCK names the package, the file and what would clear it. The coordinator sends it back to that stream or
  takes the package out of the round.

## Trend
One row per round, added by the QA agent on the round branch.

| Round | Date | Tests | Summed time | Lines | Branches | Functions | Verdict |
|---|---|---|---|---|---|---|---|
| baseline | 27 Nov 2026 | 1036 | 116.6 s | 96.9% | 94.4% | 96.6% | — |
| 1 | 28 Nov 2026 | 1151 | 98.6 s (main 92.6 s on the same machine: +6.4%) | 97.2% | 94.8% | 97.1% | PASS WITH NOTES |
| 2 | 7 Dec 2026 | 1218 | 112.4 s (main 108.4 s on the same quiet machine, two runs each: +3.7%) | 96.8% | 94.8% | 96.9% | BLOCK (K4 code-map row) |
| 3 | 7 Dec 2026 | 1261 | 122.7 s mean of 113.9 / 131.5 s (main 140.5 s, 135.3 / 145.8 s, on the same noisy 2-core machine about 1.8× slower: −12.7%, about 95 s scaled to Round 2's) | 96.9% | 95.1% | 97.2% | PASS WITH NOTES |
| 4 | 8 Dec 2026 | 1291 | 96.9 s mean of 96.9 / 96.8 s (main 109.7 s, 108.1 / 111.3 s, on the same quiet 2-core machine: −11.7%) | 96.3% | 95.2% | 97.1% | BLOCK (r4-prep park-scene kind) |
| 5 | 10 Dec 2026 | 1326 | 114.8 s mean of 116.7 / 112.9 s (main 107.7 s, 108.1 / 107.2 s, on the same quiet 2-core machine: +6.6%) | 96.4% | 95.4% | 97.1% | PASS WITH NOTES (over 5%: TH6 pays) |

Baseline notes: the slowest files are `scenes` (13.8 s), `camera-follows-mode` (12.3 s), `air-controls` (8.9 s),
`camera` (7.9 s) and `tap-rider` (7.2 s); the slowest test is the look-back check in every camera mode (5.2 s). The
least covered `src/` files are `view/gl/gl-renderer.js` (GPU only, exempt), `view/fps-meter.js` (61%) and
`view/renderer.js` (72%).

Round 1 notes: over the 5% line, paid by round 2's test-health package (`camera-follows-mode`: one game for all
modes, about 4 s). New slow tests: `park-play` ride (1.2 s) and jib (1.0 s), `real-map` sun (1.0 s), each with its
reason. No `src/` folder fell; `src/world/park/` arrives at 99%.

Round 2 notes: back under the 5% line. Test-health paid round 1: `camera-follows-mode` 11.9 s to 8.4 s and
`real-map` 2.8 s to 2.0 s (each file alone, its branch against main's `src/`); G7b's new `real-map` test puts that
file back at 3.5 s. `scenes` grew 12 s to 13.6 s (two K5 scenes). Lines fell 0.4 points: G7b's GPU-only
`view/gl/tile-textures.js` (57%, covered by `smoke:gl`). Branches fell in `src/ui/` (97% to 94%: K6's fallbacks in
`trick-names.js` and `hud.js`) and `src/view/look/` (93% to 90%: K4's `checkPark` with a missing or partial
`park`). Rotated runs pass; no flaky test in four runs.

Round 3 notes: under the budget and the 5% line, paid by TH3: `scenes` 16.6 / 17.1 s to 6.7 / 7.3 s on main vs the
round (one game per rotation), `grind-names` to about 0.8 s. `air-controls` (9.3 / 11.1 s, a `load()` per test and
per loop case) is now the slowest file. Branches rose in `src/ui/` (94 to 97%), `src/view/look/` (90 to 95%) and
`src/core/`; `src/sim/` fell (lines 100 to 99%, branches 98 to 97%: the ollie spike's `preloadStep` in `jump.js`,
untested by design) and `src/` branches 95 to 94% (`scenes.js` rail-point walk past the first segment). G5's
removed asserts in `gl-terrain`, `gl-shadow` and `gl-resilience` went with their code (`bakePaint`, `paintShadows`,
the paint texture); the `gl-resilience` bound tightened /4 to /16. New `gl/landmark-mesh.js` at 99% or more. Each
package's key test fails with its `src/` change reverted (R3-anim `contracts`, S5 `map-loader`, G5 `gl-landmarks`,
S3 `rider-preload`). Rotated runs pass; no flaky test in four runs.

Round 4 notes: under the budget and well under the 5% line, paid by TH4: `air-controls` 8.1 to 2.1 s, `tap-rider`
6.4 to under 2.4 s, `camera-follows-mode` 8.7 to 5.5 s (main vs round, the same runs). TH4 dropped look-back in
mode B: the swing in `view/camera.js` reads no mode value, and `camera.test.js` "looking back (L1)" still covers it.
Lines fell 0.6 points: G6's `gl/rider-sprite.js` (55%) and `gl/spray-mesh.js` (57%) are GPU-only past their pure
parts (`createRiderSprite`, `createSprayMesh`), covered by `smoke:gl`; their pure parts are tested in `gl-rider`.
`src/sim/` back to 100% lines, 98% branches (the ollie is tested). Each package's key test fails with its `src/`
change reverted (S2 `ollie` and `edge`, S3 `rider-anim`, S5 `play-slope`, G6 `touch-box`, prep `scenes`). BLOCK:
`scenes.test.js` swapped the park scenes' rail indexes (4, 2) for "a feature, not the kinked rail", and nothing pins
the new pick by kind (a box scene on a rail would pass). `flight.test.js` lost its MAX_LOSS-cap check with the crash
limit: the cap is unreachable at CRASH_IMPACT 15. Files over 5 s: `scenes`, `camera`, `features`, `idle-frames`,
`camera-follows-mode`, `timestep` (5.2 to 7.7 s). Rotated runs pass; no flaky test in four runs.

Round 5 notes: under the budget but over the 5% line (+7 s), paid by Round 6's test-health package. The growth is
`analog-steer` (S1 spike, 6.0 s: 12 `load()` calls, three tests over 1 s with no reason comment), `rider-scale`
(2.0 s, a `load()` per camera mode) and `map-data` (0.7 s); TH5 took `camera` from 7.8 to 4.4 s. Lines up 0.1,
branches up 0.2 points; new `core/worker-call.js`, `workers/world.js` and `world/map-world.js` at 98% or more.
`features.test.js` "small rider" moved 0.12 to 0.16 with the drawn scale 0.55 to 1 (F1): a product change, not a
loosening (on the camera's framing, `P.s`, the bound tightens from 0.109 to 0.08 of the screen; the rider shows at
15%). `rotated.test.js` TOL tightened 1e-8 to 1e-9. Each package's key test fails with its change reverted or
mutated (S1 `analog-steer`, S2 `flight` cap, S3 `rider-pose-fixes`, S4 `rider-scale`, S5 `map-data` tree identity,
prep `worker-call` failure fallback). `map-data` compares the posted world with `loadMap`, which now builds through
the same `worldFromMapData`: it proves the posting, not the refactor (a 1 m tree shift is still caught by
`map-loader`). Files over 5 s: `scenes`, `features`, `idle-frames`, `brake`, `analog-steer`, `camera-follows-mode`,
`pause`, `timestep`. Rotated runs pass; no flaky test in four runs.
