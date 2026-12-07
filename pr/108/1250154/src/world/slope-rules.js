// Steepness and data defects as terrain rules (C4c, R5): slope classes, repair of isolated DEM spikes and pits, and the
// talus rule that eases cliff faces into ramps the rider can slide down. Pure: works on a height grid, no DOM.
import { SPIKE_SLOPE, SPIKE_MIN_M, median8 } from './map-file/format.js';

/** deg, steeper than this is "steep": still rideable, the art spec draws rocks over it (art spec, R5). */
export const STEEP_DEG = 38;
/** deg, steeper than this is a "cliff" cell: no-go off the piste (R5's 45 deg), eased to a ramp by the talus rule. */
export const CLIFF_DEG = 45;
/** The class codes of a class grid (Uint8): see classifyGrid. */
export const SLOPE_CLASS = Object.freeze({ RIDEABLE: 0, STEEP: 1, CLIFF: 2 });
// The talus rule eases every cell-to-cell step to this share of the cliff slope, so the central-difference slope the
// classes use ends below CLIFF_DEG (a step of exactly 45 deg can read 45+ on a diagonal).
const TALUS_MARGIN = 0.9;
const TALUS_TAN = Math.tan(CLIFF_DEG * Math.PI / 180) * TALUS_MARGIN; // m per m
const TALUS_MAX_PASSES = 24;     // relaxation passes at most; a face that is still steeper is reported, not looped on
const TALUS_SETTLED_M = 0.02;    // m, a pass that moves no sample further than this has settled
const BLOCK_CELLS = 16;          // cells, the side of the blocks the relaxation tracks (moving ones are revisited)
const DIAGONAL = Math.SQRT2;
const RAD_TO_DEG = 180 / Math.PI;
const NEIGHBOURS = 8;

const STEEP_TAN2 = Math.tan(STEEP_DEG * Math.PI / 180) ** 2;
const CLIFF_TAN2 = Math.tan(CLIFF_DEG * Math.PI / 180) ** 2;

/** The class of a slope of squared gradient tan2 (dimensionless): RIDEABLE up to STEEP_DEG, STEEP up to CLIFF_DEG. */
function classOfTan2(tan2) {
 if (tan2 > CLIFF_TAN2) return SLOPE_CLASS.CLIFF;
 return tan2 > STEEP_TAN2 ? SLOPE_CLASS.STEEP : SLOPE_CLASS.RIDEABLE;
}

/** The class of a slope in degrees (SLOPE_CLASS.RIDEABLE up to STEEP_DEG, STEEP up to CLIFF_DEG, CLIFF above). */
export function slopeClass(deg) {
 return classOfTan2(Math.tan(deg * Math.PI / 180) ** 2);
}

/**
 * Counts the interior samples per slope class of a height grid (m, row-major, nx by ny, cell size cellM m) and
 * optionally writes their classes into `classes` (a Uint8Array of nx * ny; edge samples copy their inner neighbour).
 * Slopes are central differences, as the validator measures them. Returns {rideable, steep, cliff, maxDeg}.
 */
export function classifyGrid(heights, nx, ny, cellM, classes = null) {
 const counts = [0, 0, 0];
 let steepest2 = 0;
 for (let j = 1; j < ny - 1; j++) {
  for (let i = 1; i < nx - 1; i++) {
   const k = j * nx + i;
   const gx = (heights[k + 1] - heights[k - 1]) / (2 * cellM);
   const gy = (heights[k - nx] - heights[k + nx]) / (2 * cellM);
   const tan2 = gx * gx + gy * gy;
   const c = classOfTan2(tan2);
   counts[c]++;
   if (tan2 > steepest2) steepest2 = tan2;
   if (classes) classes[k] = c;
  }
 }
 if (classes) copyEdges(classes, nx, ny);
 const maxDeg = Math.atan(Math.sqrt(steepest2)) * RAD_TO_DEG;
 return { rideable: counts[0], steep: counts[1], cliff: counts[2], maxDeg };
}

// The border of a class grid takes the class of the sample one step inside it.
function copyEdges(classes, nx, ny) {
 for (let i = 0; i < nx; i++) {
  classes[i] = classes[nx + i];
  classes[(ny - 1) * nx + i] = classes[(ny - 2) * nx + i];
 }
 for (let j = 0; j < ny; j++) {
  classes[j * nx] = classes[j * nx + 1];
  classes[j * nx + nx - 1] = classes[j * nx + nx - 2];
 }
}

/**
 * Replaces isolated spikes and pits (a sample further than the bake's spike limit above or below the median of its 8
 * neighbours, format.js SPIKE_*) by that median; a real cliff has neighbours on both sides of it, so its median sits
 * near the sample and it stays. Edits `heights` in place; returns the number of samples replaced.
 */
export function repairSpikes(heights, nx, ny, cellM) {
 const limit = Math.max(SPIKE_MIN_M, SPIKE_SLOPE * cellM); // m
 const around = new Float64Array(NEIGHBOURS);
 const fixes = [];
 for (let j = 1; j < ny - 1; j++) {
  for (let i = 1; i < nx - 1; i++) {
   const k = j * nx + i;
   // cheap test first: a spike stands out from the mean of its 4 sides too, so most samples skip the median
   const sides = (heights[k - 1] + heights[k + 1] + heights[k - nx] + heights[k + nx]) / 4;
   if (Math.abs(heights[k] - sides) <= limit / 2) continue;
   let a = 0;
   for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) if (di || dj) around[a++] = heights[k + dj * nx + di];
   }
   const median = median8(around);
   if (Math.abs(heights[k] - median) > limit) fixes.push(k, median);
  }
 }
 // applied after the scan so that one repair never changes the neighbourhood of the next sample
 for (let f = 0; f < fixes.length; f += 2) heights[fixes[f]] = fixes[f + 1];
 return fixes.length / 2;
}

// Moves two samples towards each other until their step is at most `limit` m (volume kept); returns the move (m).
function easePair(heights, a, b, limit) {
 const step = heights[b] - heights[a];
 const excess = Math.abs(step) - limit;
 if (excess <= 0) return 0;
 const half = Math.sign(step) * excess / 2;
 heights[a] += half;
 heights[b] -= half;
 return excess / 2;
}

// The relaxation's bookkeeping: which BLOCK_CELLS-square blocks moved in the last pass (a Uint8 per block).
function createBlocks(nx, ny) {
 const bx = Math.ceil(nx / BLOCK_CELLS);
 const by = Math.ceil(ny / BLOCK_CELLS);
 return { bx, by, now: new Uint8Array(bx * by).fill(1), next: new Uint8Array(bx * by) };
}

// True when the block (ci, cj) or one of its 8 neighbours moved in the last pass.
function nearMoved(blocks, ci, cj) {
 for (let dj = Math.max(0, cj - 1); dj <= Math.min(blocks.by - 1, cj + 1); dj++) {
  for (let di = Math.max(0, ci - 1); di <= Math.min(blocks.bx - 1, ci + 1); di++) {
   if (blocks.now[dj * blocks.bx + di]) return true;
  }
 }
 return false;
}

// Eases one sample against its east, south, south-east and south-west neighbours; returns the largest move (m) and
// marks the blocks that moved.
function easeSample(heights, o, i, j) {
 const k = j * o.nx + i;
 let moved = 0;
 if (i + 1 < o.nx) moved = Math.max(moved, easePair(heights, k, k + 1, o.side));
 if (j + 1 < o.ny) {
  moved = Math.max(moved, easePair(heights, k, k + o.nx, o.side));
  if (i + 1 < o.nx) moved = Math.max(moved, easePair(heights, k, k + o.nx + 1, o.diagonal));
  if (i > 0) moved = Math.max(moved, easePair(heights, k, k + o.nx - 1, o.diagonal));
 }
 if (moved > TALUS_SETTLED_M) {
  const ci = Math.floor(i / BLOCK_CELLS);
  const cj = Math.floor(j / BLOCK_CELLS);
  o.blocks.next[cj * o.blocks.bx + ci] = 1;
  o.blocks.next[Math.min(o.blocks.by - 1, Math.floor((j + 1) / BLOCK_CELLS)) * o.blocks.bx + ci] = 1;
 }
 return moved;
}

// One pass over the blocks that are, or touch, a block that moved in the last pass; returns the largest move (m).
function talusPass(heights, o) {
 const { blocks } = o;
 let largest = 0;
 blocks.next.fill(0);
 for (let cj = 0; cj < blocks.by; cj++) {
  for (let ci = 0; ci < blocks.bx; ci++) {
   if (!nearMoved(blocks, ci, cj)) continue;
   const j1 = Math.min(o.ny, (cj + 1) * BLOCK_CELLS);
   const i1 = Math.min(o.nx, (ci + 1) * BLOCK_CELLS);
   for (let j = cj * BLOCK_CELLS; j < j1; j++) {
    for (let i = ci * BLOCK_CELLS; i < i1; i++) largest = Math.max(largest, easeSample(heights, o, i, j));
   }
  }
 }
 const spare = blocks.now;
 blocks.now = blocks.next;
 blocks.next = spare;
 return largest;
}

/**
 * The talus rule: where a step between neighbouring samples is steeper than the cliff slope, the two ease towards each
 * other (volume kept) until no step exceeds TALUS_MARGIN of it. A cliff face becomes a ramp at about 40 deg, so the
 * rider is never launched off an edge or left stranded under it. Edits `heights` in place; returns the passes used.
 */
export function easeCliffs(heights, nx, ny, cellM) {
 const side = TALUS_TAN * cellM;
 const o = { nx, ny, side, diagonal: side * DIAGONAL, blocks: createBlocks(nx, ny) };
 let passes = 0;
 while (passes < TALUS_MAX_PASSES) {
  passes++;
  if (talusPass(heights, o) <= TALUS_SETTLED_M) break;
 }
 return passes;
}

/**
 * Applies the slope rules to a freshly decoded height grid (edited in place). Returns
 * {classes: Uint8Array (SLOPE_CLASS per sample, of the grid BEFORE the talus rule: where the cliffs were),
 * before: {rideable, steep, cliff, maxDeg}, after: the same counts once eased, spikes: samples repaired, passes}.
 * The classes are what the rocks and slide-out rules read (S2, S4); the heights are what the rider rides.
 */
export function applySlopeRules(heights, nx, ny, cellM) {
 const spikes = repairSpikes(heights, nx, ny, cellM);
 const classes = new Uint8Array(nx * ny);
 const before = classifyGrid(heights, nx, ny, cellM, classes);
 const passes = before.cliff > 0 ? easeCliffs(heights, nx, ny, cellM) : 0;
 const after = before.cliff > 0 ? classifyGrid(heights, nx, ny, cellM) : before;
 return { classes, before, after, spikes, passes };
}

/**
 * (x, y m in the world) -> SLOPE_CLASS of the nearest sample, from the class grid applySlopeRules made; outside the
 * map the nearest edge sample's. What the rocks and the slide-out rule ask (R5); allocation-free.
 */
export function createSlopeClassLookup(classes, nx, ny, cellM, frame) {
 const at = { u: 0, v: 0 };
 return (x, y) => {
  frame.toGrid(x, y, at);
  const i = Math.min(nx - 1, Math.max(0, Math.round(at.u / cellM)));
  const j = Math.min(ny - 1, Math.max(0, Math.round(at.v / cellM)));
  return classes[j * nx + i];
 };
}
