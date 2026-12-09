// @areas view
// G5: the procedural maps' lift line, village and finish are GPU geometry built from the layout, and GPU mode builds no
// colour map (no col, col0 or colSnow, no 1000 x 2450 canvas, no buildColourMap) until the CPU fallback draws.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildParkMesh, FEATURE_KIND, FEATURE_STRIDE } from '../src/view/gl/park-mesh.js';
import { LANDMARK, landmarkLook, villageHouses } from '../src/view/gl/landmark-mesh.js';
import { createHangaLook } from '../src/view/look/hanga.js';
import { hexRgb } from '../src/view/look/look.js';
import { createWorld, buildWorld } from '../src/world/build.js';
import { MAP_ROTATION_DEG, load } from './harness.js';

const require = createRequire(import.meta.url);
const look = createHangaLook(require('../art/gresca-hanga-spec.js'));
const rotationRad = MAP_ROTATION_DEG * Math.PI / 180;

function makeWorld(map) {
 const world = createWorld({ rotationRad, map });
 buildWorld(world);
 return world;
}

const landmarkFeatures = (mesh) => {
 let n = 0;
 for (let o = 0; o < mesh.features.length; o += FEATURE_STRIDE) if (mesh.features[o + 5] === FEATURE_KIND.LANDMARK) n++;
 return n;
};

for (const map of ['test', 'play']) {
 describe('landmarks on the ' + map + ' map', () => {
  const world = makeWorld(map);
  const { layout, terrain, frame, course } = world;
  const mesh = buildParkMesh(course, terrain, look, frame, [], layout);
  const lift = layout.lift;
  const pylons = Math.floor((lift.y1 - lift.y0) / LANDMARK.PYLON_EVERY_M) + 1;
  const signs = Math.ceil((lift.y1 - lift.y0 - LANDMARK.SIGN_FIRST_M) / LANDMARK.SIGN_EVERY_M);

  it('has a feature per pylon, sign and house and one finish, and a real map (no layout) has none', () => {
   assert.equal(mesh.landmarks, pylons + signs + LANDMARK.HOUSES + 1);
   assert.equal(landmarkFeatures(mesh), mesh.landmarks);
   const bare = buildParkMesh(course, terrain, look, frame);
   assert.equal(bare.landmarks, 0);
   assert.equal(landmarkFeatures(bare), 0);
   assert.ok(mesh.positions.length > bare.positions.length);
  });

  it('stands on the snow: the finish line lies a hand over the ground, the village below the finish', () => {
   const at = { x: 0, y: 0 };
   const g = { u: 0, v: 0 };
   let checks = 0;
   for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i];
    const y = mesh.positions[i + 1];
    frame.toGrid(x, y, g);
    if (Math.abs(g.v - layout.FIN) > 3.5 || mesh.positions[i + 2] - terrain.height(x, y) > 0.5) continue;
    if (Math.abs(g.u - layout.cx(layout.FIN)) > LANDMARK.FINISH_HALF_WIDTH_M + 0.1) continue;
    checks++;
    assert.ok(Math.abs(mesh.positions[i + 2] - terrain.height(x, y) - LANDMARK.FINISH_LIFT_M) < 0.7, 'on the snow');
   }
   assert.ok(checks >= LANDMARK.FINISH_CHECKS * 4, 'the finish line is built');
   for (const h of villageHouses(layout)) {
    assert.ok(h.v >= layout.FIN + LANDMARK.VILLAGE_FROM_FINISH_M, 'below the finish');
    assert.ok(h.v + h.depth <= layout.H, 'inside the map');
    frame.toWorld(h.u, h.v, at);
    assert.ok(Number.isFinite(terrain.height(at.x, at.y)));
   }
  });
 });
}

describe('landmark colours', () => {
 it('are the Look\'s roles, as 0..1 RGB', () => {
  const c = landmarkLook(look);
  assert.deepEqual(c.light, [1, 1, 1], 'finish light is the Look\'s mapFinishLight');
  assert.deepEqual(c.post, hexRgb(look.colour('mapFinishPost')).map((v) => v / 255));
  assert.deepEqual(c.lift, hexRgb(look.colour('mapLift')).map((v) => v / 255));
  for (const rgb of Object.values(c)) assert.ok(rgb.every((v) => v >= 0 && v <= 1));
 });
});

describe('GPU boot builds no colour map', () => {
 for (const map of ['test', 'play']) {
  it('the ' + map + ' map: no colour map or canvas until the CPU fallback draws', async () => {
   const g = await load({ map, renderer: 'gl', warn: () => {} });
   assert.equal(g.debug.renderer().name, 'cpu', 'Node has no WebGL: the fallback');
   assert.equal(g.debug.hasColourMap(), false, 'no col at boot');
   assert.equal(g.debug.hasColourMapCanvas(), false, 'no 1000 x 2450 canvas at boot');
   g.start();
   assert.ok(Number.isFinite(g.state().speed), 'the map is placed: a run starts');
   g.frames(1);
   assert.equal(g.debug.hasColourMap(), true, 'the CPU\'s first frame builds it');
  });
 }
 it('with the CPU renderer it is built at boot, as before', async () => {
  const g = await load({ renderer: 'cpu' });
  assert.equal(g.debug.hasColourMap(), true);
  assert.equal(g.debug.hasColourMapCanvas(), true);
 });
});
