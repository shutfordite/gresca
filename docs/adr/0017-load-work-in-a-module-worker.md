# ADR 0017: load work in a module worker

Date: 10 Dec 2026. Status: accepted for the seam (G8-prep, round 5: built and tested); S5 moves the map load next,
S4 the GPU bakes after it.

## Context
G8 (ROADMAP, "G: whole mountains and a lighter frame") asks for the page to stay responsive while a map loads: "no
long task over 50 ms" with the load in a module worker, typed arrays transferred, the progress text kept and the Node
tests calling the same pure functions. Today everything runs on the main thread. `loadMapSteps` (ADR 0011) is a
generator that yields between chunks, so `src/main.js` can paint the progress, but two of its chunks are each half a
second, and the boot after it has larger tasks of its own. The world it returns is made of closures (`terrain`,
`course`, the tree and slope lookups), which `postMessage` cannot carry.

### Measured before (G8-prep, 10 Dec, `main` at 14bedf0)
Headless Chrome (google-chrome, software WebGL through SwiftShader, 820 x 1180, a desktop CPU), a Chrome trace with
the V8 sampling profiler, from navigation until 3 s after the menu shows. A long task is a main-thread `RunTask` over
50 ms; each is split by the innermost known function of each profile sample (validators, `applySlopeRules`, the
loader's generators, files under `view/gl/`, three.js, `(program)` = native work such as parsing, compiling and GL
calls). Two to four runs per map; one run shown, the range over runs where they differ. These are desktop numbers: the
iPad's are slower and are each package's to measure on the preview.

**El Tarter** (`?map=el-tarter&renderer=gl`): menu at 5.2 to 6.1 s; 9 to 11 long tasks, 3.5 to 5.6 s in all.

| At (ms) | Task (ms) | What (inside the task) | Moves? |
|---|---|---|---|
| 0, 440 | 240, 127 | parsing and compiling the page's modules (`(program)`) | no (G2's preloads already) |
| 1250 | 240 | `world/course.js` evaluated: `DEFAULT_COURSE` built at import (polyline segments and grid), then GC | no: make it lazy (S5, not a worker job) |
| 1690 | 723 | loader chunk `validate`: `JSON.parse`, `validateTerrain`, `validateCourse` 684 | **worker (S5)** |
| 2450 | 540 | loader chunk `heights`: `applySlopeRules` 507, `decodeHeights` 26 | **worker (S5)** |
| 3010 | 53 | loader chunk `course`: `buildCourse` 42 | **worker (S5)** |
| - | under 50 each | loader `corridor` (`markCorridor`, `buildCorridorTiles`) and `trees` (`placeTrees`): already chunked | worker with the rest (S5) |
| 3810 | 219 | `app.js` boot, `placeGpuMap` (`view/colour-map.js`): the minimap, `course.project` per pixel | worker (S4) or a cheaper paint |
| 4090 | 952 | `bootView`: `gl/detail-texture.js` (value noise) about 730, tree mesh 36, park mesh 30 | **detail texture: worker (S4)** |
| 5040 | 2350 to 2500 | the first frame: `(program)` 1200 to 1700 (shader compile and link, uploads), GPU tile bakes (`tile-bake.js`, `tile-rings.js`) 300 to 700, three.js 290 to 450, sun shadows 30 to 60 | **tile bakes: worker (S4)**; the shader compile is native GL, not JS |

**The play mountain** (`?renderer=gl`): menu at 5.7 to 6.7 s; 7 to 10 long tasks, 5.6 to 6.3 s in all.

| At (ms) | Task (ms) | What | Moves? |
|---|---|---|---|
| 0, 510 | 290, 146 | parsing and compiling modules | no |
| 1500 to 1700 | 160 to 240 | `DEFAULT_COURSE` at import, GC | no: lazy (S5) |
| 1750 to 2140 | 110 to 210 | `createGame`'s wiring: three.js objects, the façade, the Look | no |
| 1920 to 2380 | 1450 to 1730 | `app.js` boot: `createWorld` / `buildWorld` of the play mountain (`world/build.js`) 1310 to 1620, trees 35 to 63 | **worker (S5, second step)** |
| 3590 to 4170 | 1130 to 1190 | `bootView`: detail texture about 700, park mesh 170 to 210, landmark mesh 35 | detail texture: worker (S4); park mesh: S4 measures |
| 4720 to 5360 | 2130 to 2290 | the first frame: `(program)` 1450 to 1700, GPU tile bakes 250 to 300, three.js 220 to 400 | tile bakes: worker (S4) |

**The loader in Node 22** (`loadMapSteps` on El Tarter, three runs): 0.9 to 1.3 s in 65 chunks. `validate` 370 to
560 ms (one chunk), `heights` 230 to 400 (one chunk), `course` 33 to 87 (one chunk), `corridor` 31 to 96 (chunks up to
58 ms, usually under 26), `trees` 140 to 220 (chunks up to 37 ms). El Tarter builds 311 corridor tiles (1.5 MB), 9,605
trees and a 2,865 m run of 1,911 points.

What the numbers say: the real map's load is about 1.3 s of long tasks, all pure `world/` work, and moves whole. The
play mountain's build (1.3 to 1.6 s) is the largest single task of either boot and is the same kind of work. The rest
is view work: the detail texture (no inputs at all) and the GPU tile bakes are pure functions over typed arrays and
move as they are; the first frame's shader compile is native and stays (S4 may try `KHR_parallel_shader_compile`).

## Decision

### One worker per job, entries in `src/workers/`
- A **worker entry** is a file directly in `src/workers/`. It reads exactly one global, `self` (its own scope), and
  only to hand it to `serveRequests`; the work is in pure modules of `world/` (or `view/` bakes that touch no GL),
  which the main thread's fallback and the Node tests call directly. `test/page.test.js` enforces both: an entry's
  globals are `self` and nothing else, and its static graph reaches none of `src/main.js`, `src/app.js`, `ui/`,
  `input/` or `vendor/`. This is the one exception to "only `src/main.js` reads a browser global" (ADR 0002).
- The first entry is **`src/workers/world.js`**, "the world worker": it builds a map's world and can later answer
  questions about it (S4's bakes read the same terrain). Its task table is empty until S5.
- **No `modulepreload` for a worker.** A preload fills the page's module map, which a worker does not share. The
  worker's modules are the page's own (`world/`, `core/`), already preloaded, so the worker reads them from the HTTP
  cache; only the entry itself (a few lines) is fetched fresh. `test/page.test.js` keeps the preload list exactly the
  page's static graph plus three.js.
- **Started by `env.createWorker(name)`**, defined in `src/main.js` (the only place that reads `Worker` and
  `import.meta.url`). It returns `new Worker(new URL('./workers/' + name + '.js', import.meta.url), {type: 'module'})`,
  or `null` where `Worker` is missing or the constructor throws (a `file://` page, a blocked origin). The URL is
  relative to `main.js`, so it works from the per-commit preview folders (`SITE` already publishes `src/`). A
  factory, not a shared worker: each caller owns its worker and terminates it. `test/harness.js` gives `() => null`.
  The name is checked against `^[a-z0-9-]{1,40}$`.
- **Safari on iPad:** module workers since Safari 15 (iPadOS 15). An older Safari ignores `type: 'module'`, loads the
  entry as a classic script and fails on `import`: the worker fires `error`, and the client falls back (below). So
  there is no feature sniffing; failure is the detection.

### The protocol (`src/core/worker-call.js`)
- Request, main to worker: `{id, kind, payload}`. `id` is a number per client; several calls may be in flight.
  `payload` is structured-cloned: strings are copied (they cannot be transferred); a caller lists buffers to move
  in `transfer` only when it will not use them again.
- Replies, worker to main: `{id, type: 'progress', phase, fraction}` (as many as the task reports, in order),
  then one of `{id, type: 'done', value}` or `{id, type: 'error', name, message}`. A reply for no waiting call is
  ignored.
- **A task** is `(payload, progress) -> value` or a promise of it, in a frozen table by kind. `progress(phase,
  fraction)` posts at once; it may return a promise, and a chunked task awaits it after each chunk. In the worker
  it returns nothing; on the main thread the caller's `onProgress` returns a `setTimeout(0)` promise, so the page
  paints between chunks exactly as today. One function serves both places.
- **Transfer, don't copy:** every `ArrayBuffer` under the value (typed arrays and DataViews inside plain objects and
  arrays) is transferred by `serveRequests` (`transferablesOf`). A task therefore returns only buffers it does not
  keep. A value with a function or class instance in it fails `postMessage` with `DataCloneError`, which comes back as
  the task's error: S5's test posts the result through a real `MessageChannel` to catch that in Node.
- **Errors.** A task's own error (an invalid map file) rejects the call with the worker's `name` and `message`, and
  the fallback is **not** run: the same pure function would fail the same way, so it would only double the wait.
  `loadRealMap` already turns a rejection into today's warning and the play mountain. A failure of the **worker as a
  whole** (`error`: its script did not load or threw outside a task; `messageerror`: a reply could not be read) makes
  the client warn once (`Gresca: the worker failed (...); working on the main thread`), terminate it, and run every
  waiting and later call through `fallback(payload, onProgress)` on the main thread, from the start. No timeout: a
  hung worker is a bug, not an environment.
- **API:** `createWorkerClient(worker, warn)` returns `{call(kind, payload, {fallback, onProgress, transfer}),
  usesWorker}`; `serveRequests(port, tasks)`; `transferablesOf(value)`. `fallback` is required: there is always an
  in-thread path. Tested in Node over a real `MessageChannel` (transfer detaches the worker's buffer) and a fake worker
  (`test/worker-call.test.js`), and in Chrome by hand (the entry loads under the bench server's COEP headers,
  imports `core/worker-call.js` and answers an unknown kind with its error).

### What crosses the boundary: data out, the world rebuilt on the main thread
The worker returns **MapData**, plain data and typed arrays; the main thread rebuilds the world object from it with a
pure, synchronous `world/` function. The split, field by field (El Tarter sizes):

| MapData field | Type | From | Main thread rebuilds with |
|---|---|---|---|
| `id`, `name`, `licence`, `credits`, `warnings`, `sky`, `piste` | plain | the files | as they are (frozen again) |
| `frameSpec` | the terrain file's `frame` | the file | `createMapFrame(frameSpec)` |
| `grid` `{nx, ny, cellM}` | plain | the file | |
| `heights` | Float32Array nx x ny, **after** `applySlopeRules` (2 MB) | `decodeHeights` + rules | `Terrain.grid(heights, nx, ny, cellM, frame)` |
| `slopes` `{classes: Uint8Array nx x ny (0.5 MB), before, after, spikesRepaired}` | | `applySlopeRules` | `createSlopeClassLookup(classes, ...)` |
| `course` `{xy: Float64Array, widths: Float64Array (one per point), startS, finishS, kickers, rails, features}` | the centreline of `Course.fromRun`, finished rails, resolved features (all plain: checked) | `buildCourse` | `polylineCourseFromWorld(xy, {width: widths, terrain, ...})`: the same last step `buildCourse` takes today |
| `corridor` `{keys: Float64Array, nodes: Float32Array}` | the member tiles' keys, and each built tile's 35 x 35 nodes in key order (1.5 MB) | `markCorridor`, `buildCorridorTiles` | `createCorridorLayer` given the tiles (members and cache filled, `stats().built` counting them) |
| `trees` `{xy: Float64Array (x, y per tree, treeArr order), keys: Float64Array (each tree's treeCells key)}` | 9,605 trees (0.2 MB) | `placeTrees` | `treeArr` and `treeCells` sharing one `{x, y}` object per tree, then `createTreeLookup` |

The groomed mask (`groomedAt`) and the composed `Terrain.create({base, detail, groomed})` are rebuilt from these, as
the loader wires them today. Refiners (`opts.refiners`, functions) cannot be posted: a map's refiners are named in
the payload and looked up in the worker when there are some (none are used today); the corridor tiles carry their
result, so the main thread never needs them.

**Cost on the main thread**, estimated in Node 22 with today's functions on El Tarter's data (a throwaway prototype,
seven runs): the frame, base grid, corridor layer, the course from `xy` (segments and lookup grid), 9,605 trees and
their lookup, the slope lookup: **2 to 9 ms, median 9 ms**, plus about 1 ms to wrap 311 tiles. Posting the 2.7 MB
of arrays by copy would add about 6 ms (structured clone); transferred it is nothing. The two JSON texts (1.5 MB) are
copied into the worker once, about 1 to 2 ms. So the main thread keeps about 10 ms of the load's 1.3 s, in one task.

**Memory:** transfer means the arrays exist once, in the main thread, after the load (the held figure of ADR 0011 is
unchanged, about 6.5 MB). During the load the worker holds its world (the same 6.5 MB) and the JSON text; S5
terminates the worker when the world is built, which frees it. If S4 keeps the world worker alive to answer bakes
from its own terrain, that copy stays: 6.5 MB on El Tarter, stated against the budget in S4's PR.

**Determinism:** the worker runs the same code on the same input in the same engine, so the rebuilt world equals
today's to the bit. The test slope (`map: 'test'`, the harness, the golden trace) never goes through a worker: Node
has none, and the harness's `createWorker` is `() => null`.

### What S5 does (G8, the next package, branching from this one)
1. **Split the loader in `src/world/`** (S5's folder), keeping today's public functions:
   - `mapDataSteps(terrainInput, courseInput, opts)`: today's generator up to the trees, returning MapData (above)
     instead of the world. The same `{phase, fraction}` yields, the same chunk sizes.
   - `worldFromMapData(data, opts)`: pure and synchronous, MapData to the world object of ADR 0011, field for field
     as `loadMapSteps` returns it now (`corridor.buildSome` and `prefetch` still work on the main thread).
   - `loadMapSteps` = `yield* mapDataSteps(...)` then `return worldFromMapData(data)`; `loadMap` unchanged. Every
     existing loader test then runs the split.
   - `buildMapData({terrain, course}, progress)`: async, drives `mapDataSteps` and `await progress(phase, fraction)`
     after each chunk; returns MapData. This is the worker's task and the main thread's fallback.
   - `createCorridorLayer` accepts built tiles (`{keys, nodes}`) and exports what `worldFromMapData` needs to fill
     MapData's `corridor` (a `tilesData()` or similar).
2. **The task:** in `src/workers/world.js`, `TASKS = Object.freeze({ mapData: buildMapData })`. S5 may edit this
   file and, for this step only, `loadRealMap` in `src/main.js` and the matching `index.html` preload lines (Shared
   files, by the coordinator's leave in the G8 brief).
3. **`loadRealMap` in `src/main.js`** becomes, in outline:
   ```js
   const worker = createWorker('world');
   const client = createWorkerClient(worker, (message) => console.warn(message));
   const showProgress = (phase, fraction) => {
    text.textContent = 'Loading ' + id + ': ' + (PHASE_TEXT[phase] || phase) + ' (' + Math.round(fraction * 100) + '%)';
    return new Promise((resolve) => window.setTimeout(resolve, LOAD_YIELD_MS)); // only the in-thread path waits on it
   };
   try {
    const data = await client.call('mapData', { terrain, course }, { fallback: buildMapData, onProgress: showProgress });
    text.textContent = 'Painting the mountain...';
    return worldFromMapData(data);
   } catch (e) { /* today's warning; return null: the play mountain */ }
   finally { if (worker) worker.terminate(); }
   ```
   The fetches stay on the main thread (their errors and messages are unchanged); the texts go in the payload.
   `index.html` gains the `modulepreload` lines `test/page.test.js` then asks for (`core/worker-call.js`, the new
   `world/` file).
4. **Tests:** (a) `worldFromMapData(posted)` equals `loadMap(...)` on El Tarter or a synthetic map at sample points:
   `terrain.height` and `gradient`, `course.project`, `length`, the trees (`treeArr` order, `trees.near`), `classAt`,
   `corridor.stats()`, where `posted` is MapData sent through a real `MessageChannel` with `transferablesOf` (this
   proves it holds no function); (b) `buildMapData` reports the same phases as `loadMapSteps`; (c) an invalid file
   rejects with today's message. Existing loader tests unchanged. Golden hashes unchanged (the test slope is not
   touched).
5. **Proof in the PR:** the long-task table again with the same method (the trace script is in this package's
   report; it is a throwaway, not a tool), showing the `validate`, `heights` and `course` tasks gone from El Tarter;
   the boot time to the menu before and after; `npm run smoke:gl`; the iPad preview `?map=el-tarter` with the
   progress text still moving.
6. **Second step, if S5 has room:** the play mountain's build (1.3 to 1.6 s, the largest task) through the same
   worker: a `playWorld` task returning the procedural world's data (heights, trees, course points, the park), and
   `main.js` handing it to `createGame` as `env.world`, as a real map. It touches `app.js`'s choice of map, so it is
   its own small Shared change; the test slope stays in-thread. And `DEFAULT_COURSE` made lazy (about 200 ms on
   every boot, before anything loads), which needs no worker.

### What S4 does later (G8, the bakes)
In order of what they save: the detail texture (700 to 800 ms, no inputs: a `detailTexture` task returning 256 KB
of RGBA, which can start at boot alongside the three.js import), the boot's GPU tile bakes (250 to 700 ms) and ring
moves while riding (spread today), the minimap paint (220 ms on El Tarter), the park mesh's arrays (170 to 210 ms on
the play mountain). Bakes that read `terrain.height()` need the world in the worker: either the world worker stays
alive after the load and bakes from its own copy (6.5 MB more, no data sent per bake), or a bake worker is given the
heights and the course data (MapData already has them). S4 picks one with numbers; the GL calls themselves (uploads,
`texSubImage3D`) stay on the main thread, the worker returns the texels.

### What stays on the main thread
Module parse and compile (G2's preloads), `createGame`'s wiring, three.js objects and GL uploads, the first frame's
shader compile and link (native; the largest remaining task in software WebGL, 1.2 to 1.7 s), and anything a
user's input changes frame to frame.

## Consequences
- G8's "done when" (no long task over 50 ms in the Chrome trace) holds for **the map load** once S5 lands, and for
  the boot's JS work once S4 lands; the first frame's shader compile is not JS and stays over 50 ms in software WebGL
  (to be measured on the iPad). Proposed reading of the row: "no long task over 50 ms from the fetch to the world
  handed to `createGame`; the boot's remaining long tasks listed in the PR".
- `src/workers/` is a new kind of root: `test/page.test.js` treats each entry as one, alongside `main.js`;
  `test/facade.test.js` lets `test/worker-call.test.js` import the world worker's entry (run on a `MessagePort` as
  its `self`).
- A browser without module workers, or a worker that fails to load, gets today's in-thread load with a warning: the
  game boots the same, only without the responsiveness.
- Two copies of the world exist briefly during a load (the worker's and the main thread's), about 6.5 MB more at the
  peak on El Tarter, freed when S5 terminates the worker.
