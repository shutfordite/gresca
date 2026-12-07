// The procedural maps' landmarks on the GPU (G5): the lift line (pylons, cable, signs), the village below the finish and
// the finish arch with its checkered line, built once from the map's layout (world/build.js MAPS) as part of the park
// mesh (park-mesh.js). They were painted into the CPU colour map; the GPU draws them as geometry. A real map has no
// layout and no landmarks (nothing on a real map says where lifts or houses are). Colours are the Look's roles.
import { hash } from '../../world/noise.js';
import { hexRgb } from '../look/look.js';
import { pushVertex, addBeam, quadOut, groundNormal, beginFeature, endFeature } from './mesh-build.js';

/** Tunables of the landmarks. Lengths are metres; grid positions are the layout's (u east, v down the map). */
export const LANDMARK = Object.freeze({
 PYLON_EVERY_M: 70,        // m of grid v between lift pylons
 PYLON_HEIGHT_M: 7,        // m, a pylon's height above the snow
 PYLON_HALF_M: 0.35,       // m, half its side
 ARM_HALF_LENGTH_M: 2,     // m, half the crossarm at a pylon's top, across the line
 ARM_HALF_M: 0.15,         // m, half the crossarm's section
 CABLE_HALF_M: 0.04,       // m, half the cable's section
 SIGN_EVERY_M: 420,        // m of grid v between the lift's orange signs
 SIGN_FIRST_M: 60,         // m of grid v from the lift's top to the first sign
 SIGN_POST_HEIGHT_M: 2.6,  // m, a sign's post
 SIGN_HALF_WIDTH_M: 3,     // m, half the board across the line
 SIGN_HALF_HEIGHT_M: 0.6,  // m, half the board's height
 SIGN_HALF_DEPTH_M: 0.1,   // m, half its thickness
 HOUSES: 26,               // houses in the village
 HOUSE_DEPTH_M: 10,        // m, a house's footprint down the map
 HOUSE_WIDTH_M: 12,        // m, the narrowest house; each is up to HOUSE_WIDTH_VARY_M wider
 HOUSE_WIDTH_VARY_M: 8,
 VILLAGE_FROM_FINISH_M: 40, // m below the finish line that the houses start
 VILLAGE_SPREAD_M: 70,     // m down the map the houses spread over
 VILLAGE_CENTRE_M: 60,     // m below the finish: the row whose centreline the village centres on
 VILLAGE_HALF_WIDTH_M: 230, // m, half the width the houses spread over
 WALL_HEIGHT_M: 4,         // m, a house's walls above its highest corner of snow
 EAVE_BELOW_M: 0.3,        // m, the walls reach this far below their lowest corner of snow
 ROOF_RISE_M: 2.2,         // m, the ridge above the eaves
 RIDGE_CAP_HALF_M: 0.3,    // m, half the snow cap along the ridge
 WALL_SHADE: 0.8,          // 0..1, the walls' colour as a share of the timber colour (mapRoofAlt)
 FINISH_HALF_WIDTH_M: 40,  // m, half the finish line's width
 FINISH_CHECKS: 16,        // checks across the line (the painted line had 16 of 5 m)
 FINISH_CHECK_ALONG_M: 3,  // m, the line's depth down the map
 FINISH_LIFT_M: 0.1,       // m, the line over the snow
 FINISH_POST_HEIGHT_M: 8,  // m, the arch's posts
 FINISH_POST_HALF_M: 0.3,  // m, half a post's side
 FINISH_POST_OUT_M: 2,     // m, how far outside the line's ends the posts stand
 FINISH_BANNER_HALF_M: 0.5, // m, half the banner's height; it hangs from the posts' tops
 CULL_MARGIN_M: 2,         // m, extra radius a landmark is kept in view for
});

const unitRgb = (css) => hexRgb(css).map((c) => c / 255);

/** The landmarks' colours from the Look as 0..1 RGB: lift, liftSign, roof, roofAlt, snowRoof, wall, light, dark, post. */
export function landmarkLook(look) {
 const c = (role) => unitRgb(look.colour(role));
 const timber = c('mapRoofAlt');
 return {
  lift: c('mapLift'), liftSign: c('mapLiftMarker'), roof: c('mapRoof'), roofAlt: timber, snowRoof: c('mapRoofSnow'),
  wall: timber.map((v) => v * LANDMARK.WALL_SHADE), light: c('mapFinishLight'), dark: c('mapFinishDark'),
  post: c('mapFinishPost'),
 };
}

/**
 * The village's houses from the layout: [{u, v (grid m, the house's top-left corner), width (m across), depth (m down
 * the map), alt (true: the alternate roof colour)}]. The same hashes as the painted village. Pure; allocates.
 */
export function villageHouses(layout) {
 const L = LANDMARK;
 const out = [];
 const centre = layout.cx(layout.FIN + L.VILLAGE_CENTRE_M);
 for (let k = 0; k < L.HOUSES; k++) {
  out.push({
   u: centre - L.VILLAGE_HALF_WIDTH_M + hash(k, 1) * 2 * L.VILLAGE_HALF_WIDTH_M,
   v: layout.FIN + L.VILLAGE_FROM_FINISH_M + hash(k, 2) * L.VILLAGE_SPREAD_M,
   width: L.HOUSE_WIDTH_M + hash(k, 3) * L.HOUSE_WIDTH_VARY_M,
   depth: L.HOUSE_DEPTH_M,
   alt: hash(k, 4) <= 0.5,
  });
 }
 return out;
}

// A grid point on the snow: [x, y, z] in world m, lifted by rise m.
function gridPoint(frame, terrain, u, v, rise, scratch) {
 frame.toWorld(u, v, scratch);
 return [scratch.x, scratch.y, terrain.height(scratch.x, scratch.y) + rise];
}

// The lift's pylon at grid v, its crossarm, and the cable to the next pylon (top at nextV, or none past the last).
function addPylon(g, ctx, v, nextV) {
 const { frame, terrain, layout, colours, scratch } = ctx;
 const L = LANDMARK;
 const start = beginFeature(g);
 const foot = gridPoint(frame, terrain, layout.lift.x, v, -0.1, scratch);
 const top = [foot[0], foot[1], foot[2] + 0.1 + L.PYLON_HEIGHT_M];
 addBeam(g, foot, top, L.PYLON_HALF_M, L.PYLON_HALF_M, colours.lift, [1, 0, 0]);
 const left = gridPoint(frame, terrain, layout.lift.x - L.ARM_HALF_LENGTH_M, v, 0, scratch);
 const right = gridPoint(frame, terrain, layout.lift.x + L.ARM_HALF_LENGTH_M, v, 0, scratch);
 const armZ = top[2] - L.ARM_HALF_M;
 addBeam(g, [left[0], left[1], armZ], [right[0], right[1], armZ], L.ARM_HALF_M, L.ARM_HALF_M, colours.lift);
 let reach = L.PYLON_EVERY_M;
 if (nextV !== null) {
  const next = gridPoint(frame, terrain, layout.lift.x, nextV, 0.1 + L.PYLON_HEIGHT_M, scratch);
  addBeam(g, top, next, L.CABLE_HALF_M, L.CABLE_HALF_M, colours.lift);
  reach = Math.hypot(next[0] - top[0], next[1] - top[1]);
 }
 endFeature(g, start, top[0], top[1], reach + L.ARM_HALF_LENGTH_M + L.CULL_MARGIN_M, ctx.kind);
}

// One orange sign on a post beside the lift's line: a board across the line.
function addSign(g, ctx, v) {
 const { frame, terrain, layout, colours, scratch } = ctx;
 const L = LANDMARK;
 const start = beginFeature(g);
 const foot = gridPoint(frame, terrain, layout.lift.x, v, -0.1, scratch);
 const top = [foot[0], foot[1], foot[2] + 0.1 + L.SIGN_POST_HEIGHT_M];
 addBeam(g, foot, top, L.SIGN_HALF_DEPTH_M, L.SIGN_HALF_DEPTH_M, colours.lift, [1, 0, 0]);
 const left = gridPoint(frame, terrain, layout.lift.x - L.SIGN_HALF_WIDTH_M, v, 0, scratch);
 const right = gridPoint(frame, terrain, layout.lift.x + L.SIGN_HALF_WIDTH_M, v, 0, scratch);
 const z = top[2] - L.SIGN_HALF_HEIGHT_M;
 addBeam(g, [left[0], left[1], z], [right[0], right[1], z], L.SIGN_HALF_DEPTH_M, L.SIGN_HALF_HEIGHT_M,
  colours.liftSign);
 endFeature(g, start, foot[0], foot[1], L.SIGN_HALF_WIDTH_M + L.CULL_MARGIN_M, ctx.kind);
}

// The lift line: a pylon every PYLON_EVERY_M from y0 to y1 with its cable, and a sign every SIGN_EVERY_M.
function addLift(g, ctx) {
 const L = LANDMARK;
 const { y0, y1 } = ctx.layout.lift;
 for (let v = y0; v <= y1; v += L.PYLON_EVERY_M) {
  const next = v + L.PYLON_EVERY_M;
  addPylon(g, ctx, v, next <= y1 ? next : null);
 }
 for (let v = y0 + L.SIGN_FIRST_M; v < y1; v += L.SIGN_EVERY_M) addSign(g, ctx, v);
}

// The four corners of a grid rectangle (u0, v0)..(u1, v1) on the snow, [x, y, z] each, and their lowest and highest z.
function footprint(ctx, u0, v0, u1, v1) {
 const { frame, terrain, scratch } = ctx;
 const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map((c) => gridPoint(frame, terrain, c[0], c[1], 0, scratch));
 const zs = corners.map((p) => p[2]);
 return { corners, low: Math.min(...zs), high: Math.max(...zs) };
}

const withZ = (p, z) => [p[0], p[1], z];
const mid = (a, b, z) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z];

// One house: four timber walls, and a roof of two slopes (the one facing up the map in the roof's colour, the other
// under snow) over a ridge along the house with a snow cap. Flat-shaded.
function addHouse(g, ctx, house) {
 const L = LANDMARK;
 const { colours } = ctx;
 const start = beginFeature(g);
 const { corners, low, high } = footprint(ctx, house.u, house.v, house.u + house.width, house.v + house.depth);
 const [a, b, c, d] = corners; // a: up-left, b: up-right, c: down-right, d: down-left (grid u east, v down the map)
 const floor = low - L.EAVE_BELOW_M;
 const eave = high + L.WALL_HEIGHT_M;
 const ridge = eave + L.ROOF_RISE_M;
 const outward = (p, q) => [(p[0] + q[0]) / 2 - (a[0] + c[0]) / 2, (p[1] + q[1]) / 2 - (a[1] + c[1]) / 2, 0];
 for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) {
  quadOut(g, withZ(p, floor), withZ(q, floor), withZ(q, eave), withZ(p, eave), outward(p, q), colours.wall);
 }
 const ridgeUp = mid(a, d, ridge);
 const ridgeDown = mid(b, c, ridge);
 const roofColour = house.alt ? colours.roofAlt : colours.roof;
 quadOut(g, withZ(a, eave), withZ(b, eave), ridgeDown, ridgeUp, [0, 0, 1], roofColour);
 quadOut(g, withZ(d, eave), withZ(c, eave), ridgeDown, ridgeUp, [0, 0, 1], colours.snowRoof);
 addBeam(g, ridgeUp, ridgeDown, L.RIDGE_CAP_HALF_M, L.RIDGE_CAP_HALF_M, colours.snowRoof);
 const gable = [[a, d, ridgeUp], [b, c, ridgeDown]];
 for (const [p, q, top] of gable) {
  const n = outward(p, p);
  quadOut(g, withZ(p, eave), withZ(q, eave), top, top, [Math.sign(n[0]) || 1, Math.sign(n[1]), 0], colours.wall);
 }
 const centre = mid(a, c, 0);
 endFeature(g, start, centre[0], centre[1], Math.hypot(house.width, house.depth) / 2 + L.CULL_MARGIN_M, ctx.kind);
}

// A strip of the checkered line: one check, a quad on the snow lifted by FINISH_LIFT_M.
function addCheck(g, ctx, u0, u1, colour) {
 const { frame, terrain, scratch } = ctx;
 const L = LANDMARK;
 const v0 = ctx.layout.FIN;
 const v1 = v0 + L.FINISH_CHECK_ALONG_M;
 const p = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map((c) =>
  gridPoint(frame, terrain, c[0], c[1], L.FINISH_LIFT_M, scratch));
 const mx = (p[0][0] + p[2][0]) / 2;
 const my = (p[0][1] + p[2][1]) / 2;
 const n = groundNormal(terrain, mx, my);
 const ids = p.map((q) => pushVertex(g, q, n, colour));
 g.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

// The finish: the checkered line across the piste, a post at each end and a banner of the same checks between their tops.
function addFinish(g, ctx) {
 const L = LANDMARK;
 const { frame, terrain, layout, colours, scratch } = ctx;
 const start = beginFeature(g);
 const centre = layout.cx(layout.FIN);
 const left = centre - L.FINISH_HALF_WIDTH_M;
 const step = 2 * L.FINISH_HALF_WIDTH_M / L.FINISH_CHECKS;
 for (let k = 0; k < L.FINISH_CHECKS; k++) {
  addCheck(g, ctx, left + k * step, left + (k + 1) * step, k % 2 ? colours.light : colours.dark);
 }
 const tops = [];
 for (const side of [-1, 1]) {
  const u = centre + side * (L.FINISH_HALF_WIDTH_M + L.FINISH_POST_OUT_M);
  const foot = gridPoint(frame, terrain, u, layout.FIN, -0.1, scratch);
  const top = [foot[0], foot[1], foot[2] + 0.1 + L.FINISH_POST_HEIGHT_M];
  addBeam(g, foot, top, L.FINISH_POST_HALF_M, L.FINISH_POST_HALF_M, colours.post, [1, 0, 0]);
  tops.push(top);
 }
 const banner = tops[1][2] - L.FINISH_BANNER_HALF_M;
 const bannerStep = 1 / L.FINISH_CHECKS;
 for (let k = 0; k < L.FINISH_CHECKS; k++) {
  const lerp = (t) => [tops[0][0] + (tops[1][0] - tops[0][0]) * t, tops[0][1] + (tops[1][1] - tops[0][1]) * t, banner];
  addBeam(g, lerp(k * bannerStep), lerp((k + 1) * bannerStep), L.FINISH_POST_HALF_M / 2, L.FINISH_BANNER_HALF_M,
   k % 2 ? colours.light : colours.dark);
 }
 const mid0 = mid(tops[0], tops[1], 0);
 endFeature(g, start, mid0[0], mid0[1], L.FINISH_HALF_WIDTH_M + L.FINISH_POST_OUT_M + L.CULL_MARGIN_M, ctx.kind);
}

/**
 * Adds a procedural map's landmarks to the mesh build g (mesh-build.js newBuild): the lift line, the village and the
 * finish, each piece one feature of the given kind. layout: the map's layout (lift {x, y0, y1}, FIN, cx(v));
 * frame: the MapFrame of the layout's grid; terrain: for heights; look: the Look. Returns the number of features
 * added. Allocates (boot only).
 */
export function addLandmarks(g, layout, frame, terrain, look, kind) {
 const before = g.features.length;
 const ctx = { frame, terrain, layout, colours: landmarkLook(look), scratch: { x: 0, y: 0 }, kind };
 addLift(g, ctx);
 for (const house of villageHouses(layout)) addHouse(g, ctx, house);
 addFinish(g, ctx);
 return (g.features.length - before) / 6;
}
