// The world of a real map from its MapData (ADR 0017): the plain data and typed arrays the map loader leaves (in a
// worker or here), rebuilt with the closures of ADR 0011. Pure and synchronous: about 10 ms on El Tarter.
import { Terrain } from './terrain.js';
import { createMapFrame } from './map-frame.js';
import { polylineCourseFromWorld } from './polyline-course.js';
import { createTreeLookup } from './build.js';
import { createCorridorLayer } from './corridor-layer.js';
import { createSlopeClassLookup } from './slope-rules.js';

/** m, the groomed snow eases out over this far past the piste's edge. */
export const GROOM_EDGE_M = 6;

const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** 0..1, how groomed the snow is at (x, y): 1 on the piste, easing to 0 GROOM_EDGE_M past its edge. */
export function groomedAt(course, x, y, where) {
 if (!course) return 0;
 course.project(x, y, where);
 return 1 - smoothstep((Math.abs(where.d) - course.widthAt(where.s) / 2) / GROOM_EDGE_M);
}

/** The composed Terrain (base, corridor detail, groomed mask) of a real map; hold.course is filled in later. */
export function composeTerrain(base, corridor, hold) {
 const where = { s: 0, d: 0, tx: 0, ty: 0 };
 const groomed = (x, y) => groomedAt(hold.course, x, y, where);
 return Terrain.create({ base, detail: corridor.layer, groomed });
}

// The trees as the loader's two views of one set: treeArr in placing order, and treeCells by key, sharing the objects.
function treesFromData({ xy, keys }) {
 const treeCells = new Map();
 const treeArr = [];
 for (let i = 0; i < keys.length; i++) {
  const tree = { x: xy[2 * i], y: xy[2 * i + 1] };
  treeCells.set(keys[i], tree);
  treeArr.push(tree);
 }
 return { treeCells, treeArr };
}

/**
 * The world (ADR 0011: {id, name, frame, terrain, course, trees, treeCells, treeArr, corridor, sky, piste, credits,
 * licence, warnings, slopes}) of MapData (map-loader.js mapDataSteps; plain data, so it can be posted). The arrays are
 * kept, not copied: heights, slope classes and the corridor's nodes. opts: refiners and maxTiles, for the corridor
 * tiles still to be built (buildAtLoad: false); tiles already in MapData need neither.
 */
export function worldFromMapData(data, opts = {}) {
 const { grid, course: courseData } = data;
 const frame = createMapFrame(data.frameSpec);
 const base = Terrain.grid(data.heights, grid.nx, grid.ny, grid.cellM, frame);
 const corridor = createCorridorLayer({
  frame, refiners: opts.refiners, maxTiles: opts.maxTiles, tiles: data.corridor,
 });
 const hold = { course: null };
 const terrain = composeTerrain(base, corridor, hold);
 const course = polylineCourseFromWorld(courseData.xy, {
  width: courseData.widths, terrain, startS: courseData.startS, finishS: courseData.finishS,
  kickers: courseData.kickers, rails: courseData.rails, features: courseData.features,
 });
 hold.course = course;
 const { treeCells, treeArr } = treesFromData(data.trees);
 return {
  id: data.id, name: data.name, frame, terrain, course, treeCells, treeArr,
  trees: createTreeLookup(treeCells, frame),
  corridor: Object.freeze({
   contains: corridor.contains,
   prefetch: corridor.prefetch,
   buildSome: corridor.buildSome,
   stats: corridor.stats,
  }),
  sky: Object.freeze({ ...data.sky }),
  piste: Object.freeze({ ...data.piste }),
  credits: data.credits, licence: data.licence, warnings: data.warnings,
  slopes: Object.freeze({
   classAt: createSlopeClassLookup(data.slopes.classes, grid.nx, grid.ny, grid.cellM, frame),
   before: data.slopes.before, after: data.slopes.after, spikesRepaired: data.slopes.spikesRepaired,
  }),
 };
}
