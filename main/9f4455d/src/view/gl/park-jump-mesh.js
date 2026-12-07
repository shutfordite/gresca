// A park jump's look on the GPU (K4, spec v1.6): the snow the terrain stamps for it (world/park/jump-shape.js) dressed
// as a thin decal laid over it: the takeoff warm, the table neutral, the landing cool, the groomed sidewalls darker,
// and the dyed lip (orange-red) and knuckle (blue) lines with their paper halos. Every colour and width is the Look's
// (look.park). The decal follows the terrain's own height, so it sits on the snow the sim rides. The groomer's
// corduroy lines of the spec's finish are not drawn yet. Pure parts only: createParkMesh() puts it in the park mesh.
import { createJumpShape } from '../../world/park/jump-shape.js';
import { hexRgb } from '../look/look.js';
import { pushVertex, cross, sub, groundNormal, beginFeature, endFeature } from './mesh-build.js';

/** Tunables of the jump decals. Lengths are metres. */
export const JUMP_LOOK = Object.freeze({
 ROW_M: 1,             // m of s between the rows of the snow decal (it follows the snow's curve)
 WALL_COLS: 4,         // columns across a sidewall's face
 SNOW_RISE_M: 0.03,    // m, the snow decal above the stamped snow
 HALO_RISE_M: 0.08,    // m, a dye line's paper halo
 DYE_RISE_M: 0.13,     // m, the dye line
 DYE_COL_M: 1,         // m, the most between two columns of a dye line across the takeoff
 MIN_LIP_M: 0.05,      // m, where the snow is lower than this its edges are not told apart (the decal carries on)
 EDGE_REL: 1e-3,       // share of the snow's height below which a point counts as off the flat top
 WALL_EDGE_M: 0.002,   // m, the height at which the sidewall ends
 BISECT_STEPS: 14,     // halvings that find an edge
 CULL_MARGIN_M: 2,     // m, extra radius a jump is kept in view for
});

const CLASS_OF = Object.freeze({ xs: 'S', s: 'S', m: 'M', l: 'L', xl: 'XL' });

/** The Look's jump colours as 0..1 RGB: {takeoff, table, landing, sidewall (lit), lip, lipHalo, knuckle}. Pure. */
export function jumpLook(look) {
 const unitRgb = (hex) => hexRgb(hex).map((c) => c / 255);
 const P = look.park;
 return {
  takeoff: unitRgb(P.jumps.takeoff.lit), table: unitRgb(P.jumps.table.lit), landing: unitRgb(P.jumps.landing.lit),
  sidewall: unitRgb(P.jumps.sidewall.lit), lip: unitRgb(P.dye.lip.colour), lipHalo: unitRgb(P.dye.lip.halo),
  knuckle: unitRgb(P.dye.knuckle.colour), knuckleHalo: unitRgb(P.dye.knuckle.halo),
 };
}

// The jump placed as the terrain's features layer places it (world/park/park-layer.js): its shape, the lip (x, y m)
// and the unit direction of s (ux, uy) and of left (-uy, ux).
function placeJump(jump) {
 const [start, lip, , foot] = jump.world;
 const run = Math.hypot(foot.x - start.x, foot.y - start.y);
 const ux = (foot.x - start.x) / run;
 const uy = (foot.y - start.y) / run;
 return { shape: createJumpShape(jump, (start.z - foot.z) / run), x: lip.x, y: lip.y, ux, uy };
}

// Rows of s (m from the lip) from x0 to x1, no further apart than ROW_M, both ends included.
function rowsBetween(x0, x1) {
 const n = Math.max(1, Math.ceil((x1 - x0) / JUMP_LOOK.ROW_M));
 return Array.from({ length: n + 1 }, (_, i) => x0 + (x1 - x0) * i / n);
}

// The flat top's half width and the sidewall's outer edge (m across) at x, found on the shape itself so the decal
// matches the stamped snow whatever its sizes; null where the snow is too low to tell.
function edgesAt(shape, x, scratch) {
 const J = JUMP_LOOK;
 shape.centre(x, scratch.c);
 const top = scratch.c.r;
 if (top < J.MIN_LIP_M) return null;
 const heightAt = (d) => shape.sample(x, d, scratch.s).h;
 const search = (lo, hi, holds) => {
  for (let i = 0; i < J.BISECT_STEPS; i++) {
   const mid = (lo + hi) / 2;
   if (holds(mid)) lo = mid;
   else hi = mid;
  }
  return lo;
 };
 const inner = search(0, shape.half, (d) => heightAt(d) >= top * (1 - J.EDGE_REL));
 const outer = search(inner, shape.half + 0.01, (d) => heightAt(d) > J.WALL_EDGE_M);
 return { inner, outer };
}

// The edges of every row, a row too low to tell taking its nearest neighbour's (the takeoff's first metres, the
// landing's last); a whole zone too low takes the fallback.
function edgesOfRows(shape, xs, fallback, scratch) {
 const edges = xs.map((x) => edgesAt(shape, x, scratch));
 const known = edges.findIndex((e) => e !== null);
 if (known < 0) return xs.map(() => fallback);
 for (let i = 0; i < edges.length; i++) {
  if (edges[i] !== null) continue;
  let best = known;
  for (let k = 0; k < edges.length; k++) {
   if (edges[k] !== null && Math.abs(k - i) < Math.abs(best - i)) best = k;
  }
  edges[i] = edges[best];
 }
 return edges;
}

// A grid of vertices draped on the snow, rows x columns, from at(i, j) -> d (m across, left positive) of column j in
// row i, at xs[i] m from the lip; two triangles a cell, wound to face up.
function addDrapedGrid(g, terrain, placed, xs, nCols, across, colour, rise) {
 const index = [];
 const corner = [];
 for (let i = 0; i < xs.length; i++) {
  for (let j = 0; j < nCols; j++) {
   const d = across(i, j);
   const x = placed.x + placed.ux * xs[i] - placed.uy * d;
   const y = placed.y + placed.uy * xs[i] + placed.ux * d;
   const p = [x, y, terrain.height(x, y) + rise];
   if (i < 2 && j < 2) corner.push(p);
   index.push(pushVertex(g, p, groundNormal(terrain, x, y), colour));
  }
 }
 const up = cross(sub(corner[1], corner[0]), sub(corner[3], corner[0]))[2] > 0;
 for (let i = 0; i + 1 < xs.length; i++) {
  for (let j = 0; j + 1 < nCols; j++) {
   const a = index[i * nCols + j];
   const b = index[i * nCols + j + 1];
   const c = index[(i + 1) * nCols + j + 1];
   const d = index[(i + 1) * nCols + j];
   if (up) g.indices.push(a, b, c, a, c, d);
   else g.indices.push(a, c, b, a, d, c);
  }
 }
}

// One zone of the snow, x0 to x1 m from the lip, as a flat top and a sidewall each side, in the zone's colour.
function addZone(g, terrain, placed, x0, x1, colour, wallColour, scratch) {
 const J = JUMP_LOOK;
 const xs = rowsBetween(x0, x1);
 const half = placed.shape.half;
 const edges = edgesOfRows(placed.shape, xs, { inner: half / 2, outer: half }, scratch);
 addDrapedGrid(g, terrain, placed, xs, 3, (i, j) => edges[i].inner * (j - 1), colour, J.SNOW_RISE_M);
 for (const side of [-1, 1]) {
  addDrapedGrid(g, terrain, placed, xs, J.WALL_COLS + 1, (i, j) => side * (edges[i].inner +
   (edges[i].outer - edges[i].inner) * j / J.WALL_COLS), wallColour, J.SNOW_RISE_M);
 }
}

// A dyed line across the jump from x0 to x1 m from the lip, with its paper halo, over the flat top there.
function addDyeLine(g, terrain, placed, x0, x1, widthM, haloM, colour, haloColour, scratch) {
 const J = JUMP_LOOK;
 const mid = (x0 + x1) / 2;
 const edges = edgesAt(placed.shape, mid, scratch) ?? { inner: placed.shape.half / 2 };
 const nCols = Math.max(2, Math.ceil(2 * edges.inner / J.DYE_COL_M) + 1);
 const across = (i, j) => edges.inner * (2 * j / (nCols - 1) - 1);
 addDrapedGrid(g, terrain, placed, [x0 - haloM, x1 + haloM], nCols, across, haloColour, J.HALO_RISE_M);
 addDrapedGrid(g, terrain, placed, [x0, x1], nCols, across, colour, J.DYE_RISE_M);
 return widthM;
}

/**
 * Adds one jump's decal to g (mesh-build.js): its snow zones (the drop-in of an XL and the table in the neutral, the
 * takeoff warm, the landing cool, the sidewalls beside them), then its lip and knuckle dye lines. jump: a resolved
 * ParkJump (with world points); terrain: the Terrain (its height includes the stamped snow); look: the Look;
 * colours: jumpLook(look); kind: the feature kind to store. Allocates (boot only).
 */
export function addJump(g, terrain, jump, look, colours, kind) {
 const start = beginFeature(g);
 const placed = placeJump(jump);
 const shape = placed.shape;
 const scratch = { c: { r: 0, dr: 0 }, s: { h: 0, dhdx: 0, dhdd: 0 } };
 const tableEnd = jump.table.length;
 const zones = [
  [-shape.back, -jump.takeoff.length, colours.table, shape.back > jump.takeoff.length],
  [-jump.takeoff.length, 0, colours.takeoff, true],
  [0, tableEnd, colours.table, !jump.table.gap],
  [tableEnd, shape.front, colours.landing, true],
 ];
 for (const [x0, x1, colour, drawn] of zones) {
  if (drawn) addZone(g, terrain, placed, x0, x1, colour, colours.sidewall, scratch);
 }
 const cls = CLASS_OF[jump.size];
 const lip = look.park.dye.lip;
 const knuckle = look.park.dye.knuckle;
 const lipW = lip.widthByClassM[cls];
 const lipFrom = jump.table.gap ? -lipW : -lipW / 2; // over a gap the line stays on the takeoff
 addDyeLine(g, terrain, placed, lipFrom, lipFrom + lipW, lipW, lip.haloWidthM, colours.lip, colours.lipHalo, scratch);
 const kW = knuckle.widthByClassM[cls];
 addDyeLine(g, terrain, placed, tableEnd - kW / 2, tableEnd + kW / 2, kW, knuckle.haloWidthM, colours.knuckle,
  colours.knuckleHalo, scratch);
 endFeature(g, start, placed.x, placed.y, Math.hypot(Math.max(shape.back, shape.front), shape.half) +
  JUMP_LOOK.CULL_MARGIN_M, kind);
}
