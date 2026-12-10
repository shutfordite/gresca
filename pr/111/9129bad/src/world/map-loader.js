// The map loader (C4a): turns a gresca-map-1 terrain file and its course file (already parsed, or JSON text) into the
// same world object the procedural maps give: the terrain layer stack, the MapFrame, the Course of the run, trees,
// plus the map's sun, horizon and credits. Pure and without fetch or timers: loadMapSteps() is a generator that
// yields progress between chunks, so the caller (C4b) decides when to run each (docs/adr/0006, 0010; R1, R5).
// Memory (El Tarter, 7 x 7 km at 10 m): the heights 2 MB, the course under 0.2 MB, the corridor tiles at most 2 MB
// (all built at load: 1.5 MB), the trees about 1 MB, the lookups 0.1 MB, the slope classes 0.5 MB: about 6.5 MB held,
// 10 MB at the peak decoding.
import { Terrain } from './terrain.js';
import { createMapFrame } from './map-frame.js';
import { Course, polylineCourseFromWorld } from './polyline-course.js';
import { createCorridorLayer } from './corridor-layer.js';
import { placeTreesInTile } from './map-trees.js';
import { decodeHeights } from './map-file/format.js';
import { selectParts } from './map-file/course-run.js';
import { validateTerrain, validateCourse, widthAtS } from './map-file/validate.js';
import { NO_FEATURES, resolveFeatures } from './park-features.js';
import { applySlopeRules } from './slope-rules.js';
import { composeTerrain, worldFromMapData, GROOM_EDGE_M } from './map-world.js';

export { GROOM_EDGE_M };

/** m, the corridor's width past the piste's edge on each side: where the 2 m detail applies (R1, C4). */
export const CORRIDOR_MARGIN_M = 150;
const MARK_STEP_M = 16;        // m of s between the discs that mark the corridor's tiles
const MARK_PER_CHUNK = 64;     // discs marked per chunk
const BUILD_TILES_PER_CHUNK = 16; // corridor height tiles built per chunk (about 0.5 ms in Node)
const TREE_TILES_PER_CHUNK = 8; // corridor tiles of trees placed per chunk
const PLACEHOLDER_WIDTH_M = 30; // m, the width of the first course, which only gives the centreline
const MAX_REPORTED_ERRORS = 5;
const RAD_TO_DEG = 180 / Math.PI;
/** The loader's phases in order; each yields {phase, fraction} when it is done. */
export const LOAD_PHASES = Object.freeze(['validate', 'heights', 'course', 'corridor', 'trees']);

// Throws an Error naming the file and the first problems when a validator report is not ok.
function requireValid(report, what) {
 if (report.ok) return;
 const shown = report.errors.slice(0, MAX_REPORTED_ERRORS).join('\n  ');
 const more = report.errors.length > MAX_REPORTED_ERRORS ? '\n  (and ' + (report.errors.length - MAX_REPORTED_ERRORS) +
  ' more)' : '';
 throw new Error('map-loader: the ' + what + ' file is not valid:\n  ' + shown + more);
}

const parsed = (input) => (typeof input === 'string' ? JSON.parse(input) : input);

// A finished rail (Course contract: world ends, unit direction, length) from the file's {s0, s1, d, h, t}.
function finishRail(r, base) {
 const a = base.point(r.s0, r.d, {});
 const b = base.point(r.s1, r.d, {});
 const len = Math.hypot(b.x - a.x, b.y - a.y);
 return { ...r, x0: a.x, y0: a.y, x1: b.x, y1: b.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, len };
}

// The course of the file's run: Course.fromRun's centreline, then widths per point, the start, finish and park. The
// park's features (version 2 files, ADR 0012) get world points over the base snow (base: the terrain's base layer).
function buildCourse(terrainFile, courseFile, terrain, base) {
 const ways = selectParts(terrainFile, courseFile.run).parts.map((p) => p.points);
 const first = Course.fromRun(ways, { terrain, width: PLACEHOLDER_WIDTH_M });
 const { xy, s } = first.centreline();
 const widths = Float64Array.from(s, (m) => widthAtS(courseFile.widths, m));
 const baseSnow = (x, y) => base.height(x, y);
 return polylineCourseFromWorld(xy, {
  width: widths, terrain, startS: courseFile.startS, finishS: courseFile.finishS,
  kickers: courseFile.kickers, rails: courseFile.rails.map((r) => finishRail(r, first)),
  features: courseFile.features ? resolveFeatures(courseFile.features, first, baseSnow) : NO_FEATURES,
 });
}

/**
 * Loads a map in chunks, up to its MapData (the plain data and typed arrays worldFromMapData turns into the world:
 * what a worker can post). A generator: each next() does one chunk and yields {phase, fraction} (phase one of
 * LOAD_PHASES, fraction 0..1 of the whole load); it returns the MapData when done: {id, name, licence, credits,
 * warnings, sky, piste, frameSpec, grid: {nx, ny, cellM}, heights (Float32Array, after the slope rules), slopes:
 * {classes, before, after, spikesRepaired}, course: {xy, widths (Float64Array), startS, finishS, kickers, rails,
 * features}, corridor: {keys, builtKeys, nodes} (corridor-layer.js tilesData), trees: {xy, keys (Float64Array)}}.
 * Throws an Error naming the file and field when either file does not validate. terrainInput and courseInput: parsed
 * objects or JSON text. opts: refiners (a list of (x, y) -> m, extra corridor refinements; see corridor-layer.js),
 * maxTiles (cache size) and buildAtLoad (default true: the corridor's 2 m height tiles are built during the load, a
 * few per chunk, so riding never builds one; false leaves them to be built on demand).
 */
export function* mapDataSteps(terrainInput, courseInput, opts = {}) {
 requireValid(validateTerrain(terrainInput), 'terrain');
 const terrainFile = parsed(terrainInput);
 const courseReport = validateCourse(courseInput, terrainFile);
 requireValid(courseReport, 'course');
 const courseFile = parsed(courseInput);
 const warnings = courseReport.warnings.slice();
 yield { phase: 'validate', fraction: 0.2 };

 const { nx, ny, cellM } = terrainFile.grid;
 const frame = createMapFrame(terrainFile.frame);
 const heights = decodeHeights(terrainFile);
 const rules = applySlopeRules(heights, nx, ny, cellM); // R5: repairs spikes and eases cliff faces, in place
 const base = Terrain.grid(heights, nx, ny, cellM, frame);
 const corridor = createCorridorLayer({ frame, refiners: opts.refiners, maxTiles: opts.maxTiles });
 const hold = { course: null }; // set below: the groomed mask needs the course, the course needs the terrain
 const terrain = composeTerrain(base, corridor, hold);
 yield { phase: 'heights', fraction: 0.4 };

 const course = buildCourse(terrainFile, courseFile, terrain, base);
 hold.course = course;
 yield { phase: 'course', fraction: 0.55 };

 yield* markCorridor(course, corridor);
 if (opts.buildAtLoad !== false) yield* buildCorridorTiles(corridor);
 const treeCells = new Map();
 const treeArr = [];
 const treeWorld = { frame, course, slopeDeg: baseSlopeDeg(base), width: nx * cellM, length: ny * cellM };
 yield* placeTrees(treeWorld, corridor, treeCells, treeArr);

 return {
  id: terrainFile.id, name: courseFile.name, licence: terrainFile.licence, warnings,
  credits: [...new Set(terrainFile.sources.map((s) => s.attribution))],
  sky: { sun: courseFile.sun, horizon: courseFile.horizon, treeSet: courseFile.treeSet },
  piste: { difficulty: courseFile.run.difficulty }, // the run's OpenSkiMap difficulty ('advanced')
  frameSpec: terrainFile.frame, grid: { nx, ny, cellM }, heights,
  slopes: { classes: rules.classes, before: rules.before, after: rules.after, spikesRepaired: rules.spikes },
  course: courseData(course),
  corridor: corridor.tilesData(),
  trees: treeData(treeArr, treeCells),
 };
}

// The course as data: its centreline and one width per point, with the start, finish and finished features.
function courseData(course) {
 const { xy, s } = course.centreline();
 return {
  xy, widths: Float64Array.from(s, (m) => course.widthAt(m)),
  startS: course.startS, finishS: course.finishS,
  kickers: course.kickers, rails: course.rails, features: course.features,
 };
}

// The trees as data: x, y per tree in treeArr order, and each one's treeCells key.
function treeData(treeArr, treeCells) {
 const keyOf = new Map();
 for (const [key, tree] of treeCells) keyOf.set(tree, key);
 const xy = new Float64Array(2 * treeArr.length);
 const keys = new Float64Array(treeArr.length);
 treeArr.forEach((tree, i) => {
  xy[2 * i] = tree.x;
  xy[2 * i + 1] = tree.y;
  keys[i] = keyOf.get(tree);
 });
 return { xy, keys };
}

/**
 * Builds a world in chunks: mapDataSteps, then worldFromMapData (map-world.js) over its data. A generator: each
 * next() does one chunk and yields {phase, fraction}; it returns the world when done. Arguments as mapDataSteps.
 * The world: {id, name, frame, terrain, course, trees, treeCells, treeArr,
 * corridor ({contains, prefetch, buildSome, stats}),
 * sky ({sun: {azimuthDeg, elevationDeg} compass deg, horizon, treeSet}), piste ({difficulty}), credits ([string]),
 * licence, warnings, slopes ({classAt(x, y): SLOPE_CLASS of the file's data, before and after: counts per class
 * and maxDeg, spikesRepaired}: slope-rules.js)}.
 * It has no H, M or layout: those are the procedural map's (view/colour-map.js reads them until D2).
 */
export function* loadMapSteps(terrainInput, courseInput, opts = {}) {
 return worldFromMapData(yield* mapDataSteps(terrainInput, courseInput, opts), opts);
}

/**
 * The load for a worker or the main thread (ADR 0017): drives mapDataSteps and awaits progress(phase, fraction) after
 * each chunk (a worker's returns at once; the page's waits a tick to paint). payload: {terrain, course}, the two JSON
 * texts. Returns the MapData; rejects with the loader's error for an invalid file.
 */
export async function buildMapData({ terrain, course }, progress) {
 const steps = mapDataSteps(terrain, course);
 for (let step = steps.next(); ; step = steps.next()) {
  if (step.done) return step.value;
  await progress(step.value.phase, step.value.fraction);
 }
}

/** The whole load at once (tests, tools): loadMapSteps run to the end. Returns the world. */
export function loadMap(terrainInput, courseInput, opts) {
 const steps = loadMapSteps(terrainInput, courseInput, opts);
 for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

// (x, y) -> deg, the slope of the coarse base alone: asking the composed terrain would build every corridor tile now.
function baseSlopeDeg(base) {
 const g = { gx: 0, gy: 0 };
 return (x, y) => {
  g.gx = 0;
  g.gy = 0;
  base.gradient(x, y, g);
  return Math.atan(Math.hypot(g.gx, g.gy)) * RAD_TO_DEG;
 };
}

// Marks the tiles within the corridor of the piste from s 0 to the end, a chunk of discs at a time.
function* markCorridor(course, corridor) {
 const at = { x: 0, y: 0 };
 const count = Math.ceil(course.length / MARK_STEP_M) + 1;
 for (let i = 0; i < count; i++) {
  const s = Math.min(i * MARK_STEP_M, course.length);
  course.point(s, 0, at);
  corridor.markDisc(at.x, at.y, course.widthAt(s) / 2 + CORRIDOR_MARGIN_M);
  if ((i + 1) % MARK_PER_CHUNK === 0) yield { phase: 'corridor', fraction: 0.55 + 0.15 * (i + 1) / count };
 }
 yield { phase: 'corridor', fraction: 0.7 };
}

// Builds the corridor's height tiles ahead of any rider, a slice per chunk (El Tarter: 311 tiles, 1.5 MB, about 12 ms).
function* buildCorridorTiles(corridor) {
 while (corridor.buildSome(BUILD_TILES_PER_CHUNK) > 0) yield { phase: 'corridor', fraction: 0.75 };
 yield { phase: 'corridor', fraction: 0.8 };
}

// Scatters the trees over the corridor's tiles, a few tiles per chunk.
function* placeTrees(o, corridor, treeCells, treeArr) {
 const tiles = corridor.memberTiles();
 const treeOpts = { ...o, corridorM: CORRIDOR_MARGIN_M };
 for (let i = 0; i < tiles.length; i++) {
  placeTreesInTile(tiles[i].iu, tiles[i].iv, treeOpts, treeCells, treeArr);
  if ((i + 1) % TREE_TILES_PER_CHUNK === 0) yield { phase: 'trees', fraction: 0.8 + 0.2 * (i + 1) / tiles.length };
 }
 yield { phase: 'trees', fraction: 1 };
}
