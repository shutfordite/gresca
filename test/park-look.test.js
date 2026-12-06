// @areas view
// K4: the park's look on the GPU, from spec v1.6 through the Look: jump decals (zone colours, dyed lip and knuckle
// lines on the snow), rails as bent tubes with tape and legs, boxes with edge strips and blue sides, and the piste
// poles' spec roles. Pure mesh building in Node: the drawing itself is checked in the preview.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildParkMesh, FEATURE_KIND, FEATURE_STRIDE } from '../src/view/gl/park-mesh.js';
import { PISTE_POLE } from '../src/view/piste-poles.js';
import { createHangaLook } from '../src/view/look/hanga.js';
import { hexRgb } from '../src/view/look/look.js';
import { createWorld, buildWorld } from '../src/world/build.js';
import { MAP_ROTATION_DEG } from './harness.js';

const require = createRequire(import.meta.url);
const HANGA = require('../art/gresca-hanga-spec.js');
const look = createHangaLook(HANGA);
const world = createWorld({ rotationRad: MAP_ROTATION_DEG * Math.PI / 180, map: 'play' });
buildWorld(world);
const { course, terrain, frame } = world;
const mesh = buildParkMesh(course, terrain, look, frame);
const unitRgb = (hex) => hexRgb(hex).map((c) => c / 255);
const P = look.park;
const J = {
 takeoff: unitRgb(P.jumps.takeoff.lit), landing: unitRgb(P.jumps.landing.lit), sidewall: unitRgb(P.jumps.sidewall.lit),
 lip: unitRgb(P.dye.lip.colour), knuckle: unitRgb(P.dye.knuckle.colour),
};
const R = {
 steel: unitRgb(P.rail.tube.colour), tape: unitRgb(P.rail.tube.tape.colour), leg: unitRgb(P.rail.legs.colour),
 boxEdge: unitRgb(P.box.top.edge), boxSide: unitRgb(P.box.side.colour), boxEnd: unitRgb(P.box.side.end),
 plinth: unitRgb(P.box.legs.colour),
};

// The vertices of a mesh whose colour is c (0..1 RGB), as [x, y, z, feature index in the table].
function verticesOf(c) {
 const out = [];
 for (let v = 0; v < mesh.colours.length / 3; v++) {
  if (c.every((x, k) => Math.abs(mesh.colours[v * 3 + k] - x) < 1e-6)) {
   out.push([mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]);
  }
 }
 return out;
}

describe('the Look\'s park (spec v1.6)', () => {
 it('resolves jump, dye, rail and box colours from the spec roles', () => {
  const palette = HANGA.palette;
  assert.equal(look.park.jumps.takeoff.lit, palette.parkTakeLit);
  assert.equal(look.park.jumps.landing.shade, palette.parkLandShade);
  assert.equal(look.park.dye.lip.colour, palette.dyeLip);
  assert.equal(look.park.dye.knuckle.colour, palette.dyeKnuckle);
  assert.equal(look.park.rail.tube.tape.colour, palette.railTape);
  assert.equal(look.park.box.side.colour, palette.boxSide);
  assert.equal(look.park.dye.lip.widthByClassM.XL, HANGA.park.jumps.dyeLines.lip.widthByClassM.XL);
 });

 it('colours the piste poles from the spec roles, and sizes them as the placement does', () => {
  const roles = HANGA.park.pistePoles.roles;
  for (const [tone, role] of Object.entries(roles)) assert.equal(look.sprites.pistePole[tone], HANGA.palette[role]);
  assert.equal(look.park.pistePole.heightM, PISTE_POLE.HEIGHT_M);
  assert.equal(look.park.pistePole.topM, PISTE_POLE.TOP_M);
  assert.equal(look.park.pistePole.halfWidthM, PISTE_POLE.HALF_M);
 });
});

describe('the play mountain\'s jumps on the GPU', () => {
 it('has a decal for every jump, lying a few centimetres over the stamped snow', () => {
  const jumps = [];
  for (let o = 0; o < mesh.features.length; o += FEATURE_STRIDE) {
   if (mesh.features[o + 5] === FEATURE_KIND.JUMP) jumps.push(o);
  }
  assert.equal(jumps.length, course.features.jumps.length);
  assert.ok(jumps.length >= 8);
  for (const o of jumps) assert.ok(mesh.features[o + 4] > 3 * 100, 'the decal has many triangles');
  for (const colour of [J.takeoff, J.landing, J.sidewall]) {
   const vs = verticesOf(colour);
   assert.ok(vs.length > 100, 'each snow zone is drawn');
   for (const [x, y, z] of vs.slice(0, 200)) {
    const over = z - terrain.height(x, y);
    assert.ok(over > 0.02 && over < 0.04, 'zone decal ' + over + ' m over the snow');
   }
  }
 });

 it('draws a dyed lip line across each takeoff and a knuckle line where the landing starts', () => {
  const lip = verticesOf(J.lip);
  const knuckle = verticesOf(J.knuckle);
  for (const j of course.features.jumps) {
   const [start, lipAt, , foot] = j.world;
   const run = Math.hypot(foot.x - start.x, foot.y - start.y);
   const ux = (foot.x - start.x) / run;
   const uy = (foot.y - start.y) / run;
   const alongOf = ([x, y]) => (x - lipAt.x) * ux + (y - lipAt.y) * uy;
   const acrossOf = ([x, y]) => Math.abs((y - lipAt.y) * ux - (x - lipAt.x) * uy);
   const cls = { xs: 'S', s: 'S', m: 'M', l: 'L', xl: 'XL' }[j.size];
   const onLine = (vs, at, dye) => vs.filter((v) => Math.abs(alongOf(v) - at) <= dye.widthByClassM[cls] / 2 + 0.01 &&
    acrossOf(v) <= j.takeoff.width / 2 + 0.1);
   const lipLine = onLine(lip, j.table.gap ? -look.park.dye.lip.widthByClassM[cls] / 2 : 0, look.park.dye.lip);
   assert.ok(lipLine.length >= 8, 'a lip line on the ' + j.size + ' jump at s ' + j.s.toFixed(0));
   assert.ok(onLine(knuckle, j.table.length, look.park.dye.knuckle).length >= 8, 'a knuckle line on the same jump');
  }
  const [r, g, b] = hexRgb(HANGA.palette.dyeLip);
  assert.ok(r > b && r > g, 'the lip dye is the warm one');
  const k = hexRgb(HANGA.palette.dyeKnuckle);
  assert.ok(k[2] > k[0] && k[2] > k[1], 'the knuckle dye is the blue one');
 });
});

describe('the play mountain\'s rails and boxes on the GPU', () => {
 it('sweeps every rail as a tube through its world points, taped, on legs that reach the snow', () => {
  const rails = course.features.rails.filter((r) => r.profile === 'rail');
  assert.ok(rails.length >= 5);
  const steel = verticesOf(R.steel);
  const tape = verticesOf(R.tape);
  const legs = verticesOf(R.leg);
  assert.ok(tape.length > 0 && legs.length > 0);
  for (const r of rails) {
   for (const w of r.world) {
    const radius = Math.max(0.025, r.width / 2);
    const centre = [w.x, w.y, w.z - radius];
    const ring = steel.concat(tape).filter((v) => Math.hypot(v[0] - centre[0], v[1] - centre[1], v[2] - centre[2]) <
     2 * radius + 1e-6);
    assert.ok(ring.length >= 8, 'the tube passes through each world point of a rail');
    assert.ok(Math.max(...ring.map((v) => v[2])) <= w.z + 0.03, 'its top is the contact height');
   }
   if (r.legs) {
    const foot = legs.filter(([x, y]) => Math.hypot(x - r.world[0].x, y - r.world[0].y) < 0.1);
    assert.ok(foot.length > 0 && Math.min(...foot.map((v) => v[2])) < terrain.height(r.world[0].x, r.world[0].y),
     'a leg stands at the rail\'s start, into the snow');
   }
  }
 });

 it('draws boxes with an orange edge strip each side and blue sides', () => {
  const boxes = course.features.rails.filter((r) => r.profile === 'box');
  assert.ok(boxes.length >= 3);
  const edge = verticesOf(R.boxEdge);
  const side = verticesOf(R.boxSide);
  const end = verticesOf(R.boxEnd);
  const plinth = verticesOf(R.plinth);
  assert.ok(edge.length > 0 && side.length > 0 && end.length > 0 && plinth.length > 0);
  for (const b of boxes) {
   const w = b.world[0];
   const near = (vs) => vs.filter(([x, y]) => Math.hypot(x - w.x, y - w.y) < b.width + 0.1);
   assert.ok(near(edge).length >= 4 && near(side).length >= 4, 'edges and sides at the start of a box');
   assert.ok(near(edge).some((v) => Math.abs(v[2] - w.z) < 1e-3), 'the deck\'s top is the world point\'s height');
  }
 });

 it('builds finite geometry with unit normals, inside the memory the budget allows', () => {
  assert.ok(mesh.positions.every(Number.isFinite) && mesh.normals.every(Number.isFinite));
  for (let v = 0; v < mesh.normals.length; v += 3 * 97) {
   assert.ok(Math.abs(Math.hypot(mesh.normals[v], mesh.normals[v + 1], mesh.normals[v + 2]) - 1) < 1e-4);
  }
  assert.ok(mesh.indices.every((i) => i < mesh.positions.length / 3));
  assert.ok(mesh.indices.length / 3 < 40000, 'a park of tens of thousands of triangles at most');
 });
});
