// Entry point: builds the browser environment and starts one game. The only file that reads browser globals.
import { createGame } from './app.js';
import { startLoads } from './core/boot-loads.js';
import { createWorkerClient } from './core/worker-call.js';
import { buildMapData } from './world/map-loader.js';
import { worldFromMapData } from './world/map-world.js';
import { sceneMap } from './scenes.js';

// What the game needs from the browser. devicePixelRatio and localStorage are getters, read at each use as before:
// the ratio can change, and touching storage can throw (Safari with storage blocked), which the game catches.
// ?rot=<degrees> places the procedural map at that heading (counter-clockwise), to look at the rotated-map check
// (docs/adr/0005-enu-frame.md) in a browser. Anything that is not a finite number is ignored.
// ?scene=<name> opens a named scene, paused, and a tap rides on (src/scenes.js); without it, the normal game.
// The terrain is drawn on the GPU (src/view/renderer.js, docs/adr/0008-three-js-gpu-renderer.md); ?renderer=cpu draws
// it with the old CPU raycaster and skips loading three.js. If three.js fails to load or WebGL2 is missing, the game
// warns and draws on the CPU. ?fps=1 shows frame rate and frame time.
// ?map=test builds the test slope (the physics tests' map); without it the game opens on the steep play mountain
// (docs/adr/0009-play-slope.md). A ?scene=<name> builds the map it is authored on (scenes.js sceneMap(): the test
// slope, or the play mountain for the park scenes).
// ?map=<id> for any other id loads the real map maps/<id>.terrain.json and maps/<id>.course.json (C4b, ADR 0011):
// fetched here, built in chunks with the progress on the menu, then handed to the game. If either file fails, the
// game warns and opens on the play mountain.
const query = (name) => new URLSearchParams(window.location.search).get(name);
const REAL_MAP_ID = /^[a-z0-9-]{1,40}$/; // a real map's id: the file names in maps/
const LOAD_YIELD_MS = 0; // ms between load chunks: lets the page paint the progress
const WORKER_NAME = /^[a-z0-9-]{1,40}$/; // a worker's name: its entry file in src/workers/
// What each loader phase (world/map-loader.js LOAD_PHASES) is doing, for the menu while it runs.
const PHASE_TEXT = Object.freeze({
 validate: 'Checking the map', heights: 'Reading the heights', course: 'Laying out the run',
 corridor: 'Detailing the piste', trees: 'Planting the trees',
});

// A new module worker running src/workers/<name>.js (ADR 0017; an entry reads only its own global, `self`), or null
// where the browser has none: the caller then runs the same pure functions here (core/worker-call.js). The URL is
// relative to this file, so it works from the per-commit preview folders. A browser without module workers (Safari
// before 15) fails the worker's load instead; the worker client sees that error and falls back the same way. Every
// call makes a new worker: the caller ends it.
function createWorker(name) {
 if (!WORKER_NAME.test(name)) throw new Error('createWorker: no worker named "' + name + '"');
 if (typeof Worker !== 'function') return null;
 try {
  return new Worker(new URL('./workers/' + name + '.js', import.meta.url), { type: 'module' });
 } catch (e) { // a page the browser will not start workers from (a file:// URL, a blocked origin)
  console.warn('Gresca: no worker ' + name + ' (' + e.message + '); working on the main thread');
  return null;
 }
}

// The loaded world of a real map, or null (with a warning) when its files are missing or invalid. The load runs in the
// world worker (src/workers/world.js) and comes back as MapData; the world is rebuilt here, about 10 ms (ADR 0017).
// With no worker (or one that fails) the same buildMapData runs on this thread, a chunk per timer tick as before.
async function loadRealMap(id) {
 const text = document.getElementById('t');
 const file = async (kind) => {
  const response = await fetch('maps/' + id + '.' + kind + '.json');
  if (!response.ok) throw new Error('maps/' + id + '.' + kind + '.json answered HTTP ' + response.status);
  return response.text();
 };
 const showProgress = (phase, fraction) => {
  text.textContent = 'Loading ' + id + ': ' + (PHASE_TEXT[phase] || phase) + ' (' + Math.round(fraction * 100) + '%)';
  return new Promise((resolve) => window.setTimeout(resolve, LOAD_YIELD_MS)); // only the in-thread path waits on it
 };
 let worker = null;
 try {
  text.textContent = 'Fetching ' + id + '...';
  const [terrain, course] = await Promise.all([file('terrain'), file('course')]);
  worker = createWorker('world');
  const client = createWorkerClient(worker, (message) => console.warn(message));
  const data = await client.call('mapData', { terrain, course }, { fallback: buildMapData, onProgress: showProgress });
  text.textContent = 'Painting the mountain...'; // the game's boot (app.js) takes it from here
  return worldFromMapData(data);
 } catch (e) {
  console.warn('Gresca: could not load the map ' + id + ' (' + e.message + '); opening the play mountain');
  return null;
 } finally {
  if (worker) worker.terminate(); // frees the worker's copy of the world
 }
}

const mapParam = query('map');
const realMapId = mapParam && mapParam !== 'test' && mapParam !== 'play' && !query('scene') &&
 REAL_MAP_ID.test(mapParam) ? mapParam : null;
const rotDeg = Number(query('rot'));
const renderer = query('renderer') === 'cpu' ? 'cpu' : 'gl';
// The three.js import and the real map's files load together (core/boot-loads.js); index.html preloads both for it.
const { THREE, world } = await startLoads({
 renderer, mapId: realMapId, loadMap: loadRealMap, warn: (message) => console.warn(message),
 importThree: () => import('../vendor/three/three.module.js'),
});

const env = Object.freeze({
 scene: query('scene'),
 renderer,
 THREE,
 map: query('scene') ? sceneMap(query('scene')) : (query('map') === 'test' ? 'test' : 'play'),
 world, // a loaded real map (?map=<id>), or null
 // The menu's map picker: reload into map id ('play' is the play mountain), keeping ?cam=, ?renderer= and the rest.
 openMap(id) {
  const url = new URL(window.location.href);
  if (id === 'play') url.searchParams.delete('map'); else url.searchParams.set('map', id);
  url.searchParams.delete('scene'); // a scene picks its own map
  window.location.assign(url.href);
 },
 cam: query('cam'), // ?cam=<id>: the camera mode to start in (A, B or C)
 spike: query('spike') || '', // ?spike=<name>: a feel spike's flag, read by the stream that owns it (AGENTS.md)
 showFps: query('fps') === '1',
 createWorker, // (name) -> a module Worker for src/workers/<name>.js, or null (ADR 0017)
 now: () => performance.now(),
 warn: (message) => console.warn(message),
 mapRotationRad: Number.isFinite(rotDeg) ? rotDeg * Math.PI / 180 : 0,
 document,
 window,
 get localStorage() { return window.localStorage; },
 get devicePixelRatio() { return window.devicePixelRatio; },
 requestAnimationFrame: (callback) => window.requestAnimationFrame(callback),
 setTimeout: (callback, ms) => window.setTimeout(callback, ms),
 HANGA: window.HANGA,
 RiderAnim: window.RiderAnim,
});

window.Gresca = createGame(env);
