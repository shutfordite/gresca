# src/workers: module workers (ADR 0017)

Each `.js` file directly in this folder is a **worker entry**: `src/main.js` starts it with `env.createWorker(name)`
(`new Worker(new URL('./workers/<name>.js', import.meta.url), { type: 'module' })`), or gets `null` and works
in-thread. Rules:
- An entry reads one global, `self`, and only to hand it to `serveRequests` (`src/core/worker-call.js`); the lint in
  `test/page.test.js` allows exactly that. The work itself lives in pure modules of `world/` (or `view/` bakes that
  touch no GL): the main thread's fallback and the Node tests call the same functions with no worker.
- A task returns plain data and typed arrays, never a function or class instance; every buffer in its result is
  transferred (moved, not copied), so a task returns only buffers it does not keep.
- Its static graph never reaches `src/main.js`, `src/app.js`, `ui/`, `input/` or `vendor/` (three.js).
- No `modulepreload` line: a preload fills the page's module map, which a worker does not share. Its modules are
  the page's own (`world/`, `core/`), so it reads them from the HTTP cache.

| To change | Edit | Tests |
|---|---|---|
| The world worker's tasks by kind (`mapData`: the real map's load, S5; GPU bakes, S4) | `world.js` | `worker-call`, `map-data` |
| The request protocol, progress, transfer, the in-thread fallback | `src/core/worker-call.js` | `worker-call` |
