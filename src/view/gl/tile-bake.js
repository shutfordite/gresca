// What one tile of the GPU terrain's rings holds besides its heights (ADR 0015, G7b): the surface bytes (groomed,
// the trees' shadows, the loose snow's depth) at the tile's level, and on level 0 the piste's across coordinate.
// Pure: a loaded world's terrain, course and trees in, one reused scratch per kind out; nothing map-sized is kept.
// Texel (a, b) of tile (L, ti, tj) is grid (u, v) = ((64 ti + a) 2^L, (64 tj + b) 2^L) of the map's frame, as the
// heights (world/height-tiles.js). Memory: the scratches (40 KiB), the near-course mask (1 B a 32 m cell: 48 KiB on a
// 7 x 7 km map) and the trees by 64 m cell (8 B a tree and 4 B a cell: about 130 KiB on El Tarter).
import { TILE_TEXELS, levelSpacingM } from '../../world/height-tiles.js';
import { powderDepth } from '../../world/snow.js';
import { SUN_SHADOW, treeShadowCover } from './sun-shadow.js';
import { halfArray } from './terrain-bake.js';

/** The surface texture's four bytes a texel, in order (gl-budget.js counts them). */
export const SURFACE_CHANNELS = Object.freeze(['groomed', 'treeVisibility', 'powder', 'spare']);

/** Tunables of the tiles' surface. Lengths in m; strides in texels of the tile's level. */
export const TILE_SURFACE = Object.freeze({
 PISTE_LATTICE_M: 4,    // m, the finest spacing groomed and the across coordinate are sampled at (linear between)
 PISTE_MIN_STRIDE: 2,   // texels, and at least this many apart: 8 m on level 2, 16 m on level 3, under the view's
                        // pixels there (groomed eases out over 6 m past the piste's edge, world/map-loader.js)
 POWDER_STRIDE: 4,      // texels between the loose snow's samples at every level (linear between: it is smooth)
 POWDER_M_PER_BYTE: 0.004, // m of loose snow per byte step: 0..1.02 m (world/snow.js POWDER.MAX_M is 0.9)
 NEAR_CELL_M: 32,       // m, the side of a cell of the near-course mask
 NEAR_MARGIN_M: 40,     // m past the piste's half width that may still be groomed (the procedural mask reaches 34 m)
 NEAR_END_M: 64,        // m the mask runs on past the course's ends (its first and last segments extend)
 TREE_CELL_M: 64,       // m, the side of a cell of the trees' index (a level-0 tile)
});

const BYTE = 255;
const TEXELS = TILE_TEXELS * TILE_TEXELS;

/**
 * A mask of the cells of the map's grid near the course (1) or not (0): where the snow may be groomed. Course queries
 * far from the run are slow (a search outward), so the tiles ask them only here. Built by walking the course.
 * frame: the map's MapFrame; widthM, lengthM: the grid's extent (m). Returns {near(u, v) -> boolean, bytes}.
 */
export function nearCourseMask(course, frame, widthM, lengthM) {
 const S = TILE_SURFACE;
 const nu = Math.ceil(widthM / S.NEAR_CELL_M);
 const nv = Math.ceil(lengthM / S.NEAR_CELL_M);
 const mask = new Uint8Array(nu * nv);
 const p = { x: 0, y: 0 };
 const g = { u: 0, v: 0 };
 const stepM = S.NEAR_CELL_M / 2;
 for (let s = -S.NEAR_END_M; s <= course.length + S.NEAR_END_M; s += stepM) {
  course.point(s, 0, p);
  frame.toGrid(p.x, p.y, g);
  const reach = course.widthAt(Math.max(0, Math.min(course.length, s))) / 2 + S.NEAR_MARGIN_M + stepM;
  const i0 = Math.max(0, Math.floor((g.u - reach) / S.NEAR_CELL_M));
  const i1 = Math.min(nu - 1, Math.floor((g.u + reach) / S.NEAR_CELL_M));
  const j0 = Math.max(0, Math.floor((g.v - reach) / S.NEAR_CELL_M));
  const j1 = Math.min(nv - 1, Math.floor((g.v + reach) / S.NEAR_CELL_M));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) mask[j * nu + i] = 1;
 }
 function near(u, v) {
  const i = Math.floor(u / S.NEAR_CELL_M);
  const j = Math.floor(v / S.NEAR_CELL_M);
  return i >= 0 && j >= 0 && i < nu && j < nv && mask[j * nu + i] === 1;
 }
 return { near, bytes: mask.byteLength };
}

/**
 * The trees by cell of TREE_CELL_M on the map's grid: {cells (Int32Array nu nv + 1, the first tree of each cell), uv
 * (Float32Array, each tree's grid u, v m, by cell), nu, nv, bytes}. treeArr: the world's trees ({x, y} world m).
 */
export function treeIndex(treeArr, frame, widthM, lengthM) {
 const size = TILE_SURFACE.TREE_CELL_M;
 const nu = Math.ceil(widthM / size);
 const nv = Math.ceil(lengthM / size);
 const cells = new Int32Array(nu * nv + 1);
 const cellOf = new Int32Array(treeArr.length);
 const g = { u: 0, v: 0 };
 for (let n = 0; n < treeArr.length; n++) {
  frame.toGrid(treeArr[n].x, treeArr[n].y, g);
  const i = Math.min(nu - 1, Math.max(0, Math.floor(g.u / size)));
  const j = Math.min(nv - 1, Math.max(0, Math.floor(g.v / size)));
  cellOf[n] = j * nu + i;
  cells[cellOf[n] + 1]++;
 }
 for (let k = 0; k < nu * nv; k++) cells[k + 1] += cells[k];
 const fill = cells.slice(0, nu * nv);
 const uv = new Float32Array(treeArr.length * 2);
 for (let n = 0; n < treeArr.length; n++) {
  frame.toGrid(treeArr[n].x, treeArr[n].y, g);
  const at = fill[cellOf[n]]++;
  uv[at * 2] = g.u;
  uv[at * 2 + 1] = g.v;
 }
 return { cells, uv, nu, nv, bytes: cells.byteLength + uv.byteLength };
}

// Fills out (TEXELS values) from a lattice of (n + 1)^2 samples every stride texels (rows of v), linear between.
function upsample(lattice, n, stride, out) {
 const side = n + 1;
 for (let b = 0; b < TILE_TEXELS; b++) {
  const j = Math.min(n - 1, Math.floor(b / stride));
  const fb = b / stride - j;
  for (let a = 0; a < TILE_TEXELS; a++) {
   const i = Math.min(n - 1, Math.floor(a / stride));
   const fa = a / stride - i;
   const k = j * side + i;
   const top = lattice[k] + (lattice[k + 1] - lattice[k]) * fa;
   const bottom = lattice[k + side] + (lattice[k + side + 1] - lattice[k + side]) * fa;
   out[b * TILE_TEXELS + a] = top + (bottom - top) * fb;
  }
 }
}

/** Levels whose tiles carry a surface: the clipmap draws levels 0 to 3; level 4's heights only cast shadows. */
export const SURFACE_LEVELS = 4;
/** Rows of heights one bake phase fills: a tile's heights take TILE_TEXELS / HEIGHT_ROWS phases. */
export const HEIGHT_ROWS = 16;
const HEIGHT_PHASES = TILE_TEXELS / HEIGHT_ROWS;
const PISTE_PHASES = 2;  // the groomed lattice's rows in this many phases
const POWDER_PHASES = 4; // the loose snow's lattice rows in this many (near the piste each sample is ~5 heights)
const TREE_PHASES = 2;   // the trees' shadows, a share of the index's rows of cells each
const SURFACE_PHASES = Object.freeze([
 ...Array(PISTE_PHASES).fill('piste'),
 ...Array(POWDER_PHASES).fill('powder'),
 ...Array(TREE_PHASES).fill('trees'),
 'pack',
]);
const FIRST_TREE_PHASE = PISTE_PHASES + POWDER_PHASES;

/** How many phases (bake steps of about a millisecond each) a tile of level L takes. */
export const tilePhases = (level) => HEIGHT_PHASES + (level < SURFACE_LEVELS ? SURFACE_PHASES.length : 0);

/**
 * The tile baker of a loaded world: {terrain, frame (the map's MapFrame), course, treeArr, sun (unit vector toward
 * the sun on the grid [u, v, up], snow-material.js sunOnGrid)}. A tile is baked in tilePhases(level) phases, so a
 * ring move can be spread over frames: phase(level, ti, tj, k) for k from 0 to the last, in order, then
 * out = {heights (Float32Array TEXELS, m: world/height-tiles.js tileHeights), surface (Uint8Array TEXELS x 4,
 * SURFACE_CHANNELS; null past SURFACE_LEVELS), across (Uint16Array TEXELS of half floats, m; level 0 only, else
 * null)}: the same scratches every tile, so upload them before baking the next. cpuBytes: what it keeps. The loose
 * snow is the terrain's own model (world/snow.js powderDepth) before grooming packs it; the shader multiplies by
 * (1 - groomed), which is the terrain's powder() exactly while the terrain uses that model (every map does).
 */
export function createTileBaker({ terrain, frame, course, treeArr, sun }) {
 const widthM = terrain.bounds.width;
 const lengthM = terrain.bounds.length;
 const near = nearCourseMask(course, frame, widthM, lengthM);
 const trees = treeIndex(treeArr, frame, widthM, lengthM);
 const loosePowder = powderDepth(terrain.height, terrain.gradient, () => 0, terrain.bounds);
 const heights = new Float32Array(TEXELS);
 const surface = new Uint8Array(TEXELS * 4);
 const groomed = new Float32Array(TEXELS);
 const across = new Float32Array(TEXELS);
 const powder = new Float32Array(TEXELS);
 const visibility = new Float32Array(TEXELS);
 const lattice = () => new Float32Array((TILE_TEXELS + 1) * (TILE_TEXELS + 1));
 const pisteG = lattice(); // groomed 0..1 on the piste lattice
 const pisteD = lattice(); // m, the piste's across coordinate on it (level 0)
 const powderL = lattice(); // m, the loose snow on the powder lattice
 const half = new Uint16Array(TEXELS);
 const at = { x: 0, y: 0 };
 const where = { s: 0, d: 0, tx: 0, ty: 0 };
 const out = { heights, surface: null, across: null };

 // rows b0 .. b0 + HEIGHT_ROWS - 1 of the tile's heights (world/height-tiles.js tileHeights, a few rows at a time)
 function bakeHeights(u0, v0, step, b0) {
  for (let b = b0; b < b0 + HEIGHT_ROWS; b++) {
   for (let a = 0; a < TILE_TEXELS; a++) {
    frame.toWorld(u0 + a * step, v0 + b * step, at);
    heights[b * TILE_TEXELS + a] = terrain.height(at.x, at.y);
   }
  }
 }

 // texels between the groomed lattice's samples on a level
 const pisteStride = (step) => Math.max(TILE_SURFACE.PISTE_MIN_STRIDE, TILE_SURFACE.PISTE_LATTICE_M / step);
 // lattice rows part / parts of n + 1
 const rowFrom = (n, part, parts) => Math.round((n + 1) * part / parts);

 // groomed (pisteG) and, on level 0, the across coordinate (pisteD) every stride texels near the course: the rows of
 // part `part` of PISTE_PHASES.
 function bakePiste(level, u0, v0, step, part) {
  const stride = pisteStride(step);
  const n = TILE_TEXELS / stride;
  for (let j = rowFrom(n, part, PISTE_PHASES); j < rowFrom(n, part + 1, PISTE_PHASES); j++) {
   for (let i = 0; i <= n; i++) {
    const u = u0 + i * stride * step;
    const v = v0 + j * stride * step;
    const k = j * (n + 1) + i;
    pisteG[k] = 0;
    pisteD[k] = 0;
    if (!near.near(u, v)) continue;
    frame.toWorld(u, v, at);
    pisteG[k] = terrain.groomed(at.x, at.y);
    if (level === 0) pisteD[k] = course.project(at.x, at.y, where).d;
   }
  }
 }

 // the loose snow's depth every POWDER_STRIDE texels (powderL): the rows of part `part` of POWDER_PHASES
 function bakePowder(u0, v0, step, part) {
  const stride = TILE_SURFACE.POWDER_STRIDE;
  const n = TILE_TEXELS / stride;
  for (let j = rowFrom(n, part, POWDER_PHASES); j < rowFrom(n, part + 1, POWDER_PHASES); j++) {
   for (let i = 0; i <= n; i++) {
    frame.toWorld(u0 + i * stride * step, v0 + j * stride * step, at);
    powderL[j * (n + 1) + i] = loosePowder(at.x, at.y);
   }
  }
 }

 function pack(level, step) {
  const stride = pisteStride(step);
  upsample(pisteG, TILE_TEXELS / stride, stride, groomed);
  if (level === 0) upsample(pisteD, TILE_TEXELS / stride, stride, across);
  upsample(powderL, TILE_TEXELS / TILE_SURFACE.POWDER_STRIDE, TILE_SURFACE.POWDER_STRIDE, powder);
  for (let k = 0; k < TEXELS; k++) {
   surface[k * 4] = Math.round(Math.max(0, Math.min(1, groomed[k])) * BYTE);
   surface[k * 4 + 1] = Math.round(visibility[k] * BYTE);
   surface[k * 4 + 2] = Math.min(BYTE, Math.round(powder[k] / TILE_SURFACE.POWDER_M_PER_BYTE));
   surface[k * 4 + 3] = BYTE;
  }
  if (level === 0) halfArray(across, half);
 }

 function bakeTrees(u0, v0, step, part) {
  if (part === 0) visibility.fill(1);
  castTileTreeShadows(visibility, trees, sun, u0, v0, step, part / TREE_PHASES, (part + 1) / TREE_PHASES);
 }

 function phase(level, ti, tj, k) {
  const step = levelSpacingM(level);
  const u0 = ti * TILE_TEXELS * step;
  const v0 = tj * TILE_TEXELS * step;
  if (k < HEIGHT_PHASES) {
   bakeHeights(u0, v0, step, k * HEIGHT_ROWS);
  } else {
   const n = k - HEIGHT_PHASES;
   const kind = SURFACE_PHASES[n];
   if (kind === 'piste') bakePiste(level, u0, v0, step, n);
   else if (kind === 'powder') bakePowder(u0, v0, step, n - PISTE_PHASES);
   else if (kind === 'trees') bakeTrees(u0, v0, step, n - FIRST_TREE_PHASE);
   else pack(level, step);
  }
  out.surface = level < SURFACE_LEVELS ? surface : null;
  out.across = level === 0 ? half : null;
  return out;
 }

 const scratch = [heights, surface, groomed, across, powder, visibility, pisteG, pisteD, powderL, half];
 const scratchBytes = scratch.reduce((sum, a) => sum + a.byteLength, 0);
 return { phase, out, cpuBytes: scratchBytes + near.bytes + trees.bytes };
}

// The sun's horizontal direction on the grid and the slope of its rays, or null for a sun overhead.
function sunRays(sun) {
 const flat = Math.hypot(sun[0], sun[1]);
 if (flat < 1e-6) return null;
 return { du: sun[0] / flat, dv: sun[1] / flat, tan: sun[2] / flat };
}

/**
 * Takes sun from the tile's texels (vis, TEXELS values 0..1, texel (a, b) at grid (u0 + a step, v0 + b step) m) in
 * the soft shadow of every tree of the index near it (sun-shadow.js treeShadowCover). On a level coarser than the
 * shadow's width the shadow is widened to the texel and made fainter by as much, so a forest keeps its darkness far
 * away instead of flickering. from, to (optional, 0..1): only the trees of that share of the rows of cells. Allocates
 * nothing.
 */
export function castTileTreeShadows(vis, trees, sun, u0, v0, step, from = 0, to = 1) {
 const rays = sunRays(sun);
 if (rays === null || trees.uv.length === 0) return vis;
 const S = SUN_SHADOW;
 const length = Math.min(S.TREE_MAX_LENGTH_M, S.TREE_HEIGHT_M / rays.tan);
 const widen = Math.max(1, step / (2 * S.TREE_ROOT_HALF_WIDTH_M));
 // m around the shadow's centre line that it can reach: its widest half, softened, and a texel
 const pad = S.TREE_ROOT_HALF_WIDTH_M * widen + S.TREE_SOFT_ROOT_M + S.TREE_SOFT_PER_M * length + step;
 const reach = length + pad; // m from a trunk
 const size = TILE_SURFACE.TREE_CELL_M;
 const span = TILE_TEXELS * step;
 const i0 = Math.max(0, Math.floor((u0 - reach) / size));
 const i1 = Math.min(trees.nu - 1, Math.floor((u0 + span + reach) / size));
 const jLo = Math.max(0, Math.floor((v0 - reach) / size));
 const jHi = Math.min(trees.nv - 1, Math.floor((v0 + span + reach) / size));
 const rows = jHi - jLo + 1;
 const j0 = jLo + Math.round(rows * from);
 const j1 = jLo + Math.round(rows * to) - 1;
 for (let j = j0; j <= j1; j++) {
  for (let i = i0; i <= i1; i++) {
   const cell = j * trees.nu + i;
   for (let n = trees.cells[cell]; n < trees.cells[cell + 1]; n++) {
    castOne(vis, trees.uv[n * 2], trees.uv[n * 2 + 1], rays, length, widen, pad, u0, v0, step);
   }
  }
 }
 return vis;
}

// One tree's shadow on the tile's texels within pad m of its line away from the sun.
function castOne(vis, tu, tv, rays, length, widen, pad, u0, v0, step) {
 const awayU = -rays.du;
 const awayV = -rays.dv;
 const a0 = Math.max(0, Math.ceil((Math.min(tu, tu + awayU * length) - pad - u0) / step));
 const a1 = Math.min(TILE_TEXELS - 1, Math.floor((Math.max(tu, tu + awayU * length) + pad - u0) / step));
 const b0 = Math.max(0, Math.ceil((Math.min(tv, tv + awayV * length) - pad - v0) / step));
 const b1 = Math.min(TILE_TEXELS - 1, Math.floor((Math.max(tv, tv + awayV * length) + pad - v0) / step));
 const strength = SUN_SHADOW.TREE_STRENGTH / widen;
 for (let b = b0; b <= b1; b++) {
  for (let a = a0; a <= a1; a++) {
   const du = u0 + a * step - tu;
   const dv = v0 + b * step - tv;
   const along = du * awayU + dv * awayV;
   const across = (-du * awayV + dv * awayU) / widen;
   const cover = treeShadowCover(along, across, length);
   if (cover > 0) vis[b * TILE_TEXELS + a] *= 1 - strength * cover;
  }
 }
}
