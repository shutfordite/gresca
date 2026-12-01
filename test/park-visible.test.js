// @areas view
// The play mountain's park is drawn: every course.features rail and box and every jump has triangles on the GPU path
// and strokes on the CPU path (a fix to Round 1, where both drew only course.rails and course.kickers).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildParkMesh, FEATURE_KIND, FEATURE_STRIDE } from '../src/view/gl/park-mesh.js';
import { createHangaLook } from '../src/view/look/hanga.js';
import { createWorld, buildWorld } from '../src/world/build.js';
import { MAP_ROTATION_DEG, load } from './harness.js';

const require = createRequire(import.meta.url);
const look = createHangaLook(require('../art/gresca-hanga-spec.js'));
const world = createWorld({ rotationRad: MAP_ROTATION_DEG * Math.PI / 180, map: 'play' });
buildWorld(world);
const { course, terrain, frame } = world;

describe('the play mountain park is drawn', () => {
 it('the GPU mesh has a rail feature with triangles for every features rail and box, and flags', () => {
  const mesh = buildParkMesh(course, terrain, look, frame);
  const rails = course.features.rails;
  assert.ok(rails.length > 0 && course.features.jumps.length > 0);
  assert.equal(mesh.featureRails, rails.length);
  const table = [];
  for (let o = 0; o < mesh.features.length; o += FEATURE_STRIDE) {
   table.push(Array.from(mesh.features.subarray(o, o + FEATURE_STRIDE)));
  }
  const drawn = table.filter((f) => f[5] === FEATURE_KIND.RAIL);
  assert.equal(drawn.length, rails.length);
  assert.ok(drawn.every((f) => f[4] >= 3 * 12), 'each has the triangles of at least a bar and a post');
  assert.equal(table.filter((f) => f[5] === FEATURE_KIND.FLAG).length, rails.length + 2 * course.features.jumps.length);
  assert.equal(mesh.counts.flags, rails.length + 2 * course.features.jumps.length);
 });

 it('the rails and boxes stand on their world points and posts reach the snow', () => {
  const mesh = buildParkMesh(course, terrain, look, frame);
  const r = course.features.rails[0];
  const zs = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
   if (Math.hypot(mesh.positions[i] - r.world[0].x, mesh.positions[i + 1] - r.world[0].y) < 0.1) {
    zs.push(mesh.positions[i + 2]);
   }
  }
  assert.ok(Math.max(...zs) <= r.world[0].z + 1e-3 && Math.max(...zs) > r.world[0].z - 0.3, 'bar at its top');
  assert.ok(Math.min(...zs) < terrain.height(r.world[0].x, r.world[0].y), 'post down to the snow');
 });

 it('the CPU renderer draws features rails and flags (through the façade)', async () => {
  const g = await load({ map: 'play' });
  const rail = course.features.rails[0].points[0];
  const at = course.point(rail.s - 25, rail.d, { x: 0, y: 0 });
  g.raw.place({ x: at.x, y: at.y, vx: 0, vy: 0 });
  g.frames(40, 1 / 60);
  assert.ok(g.debug.drawn().rails > 0, 'rail bars drawn');
  assert.ok(g.debug.drawn().flags > 0, 'rail flags drawn');
 });
});
