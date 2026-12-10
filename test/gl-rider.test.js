// @areas view
// The rider and spray on the GPU (G6, gl/rider-sprite.js, gl/spray-mesh.js): the rider's quad sits where the 2D
// overlay drew the rider, on whole pixels, holds every pose, and is depth-tested a little in front of the rider; the
// spray's instances are the 2D puffs. Node has no WebGL: the GL draw itself is checked by npm run smoke:gl.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './harness.js';
import { RIDER_DRAW_SCALE as RIDER_SCALE } from '../src/view/gl/gl-projection.js';
import { NEAR_M, FAR_M } from '../src/view/gl/gl-projection.js';
import { RIDER_SPRITE, ndcDepth, placeRider, riderBoxPx } from '../src/view/gl/rider-sprite.js';
import { fillSpray } from '../src/view/gl/spray-mesh.js';

const WIPEOUT_PIVOT = 0.9; // rider m above the feet the wipeout tumbles around (draw.js)
// canvas px per metre at the rider, and the row of the snow under it (draw.js riderMetrePx, riderFeetY)
const riderMetrePx = (c) => c.focalPx / c.back * c.pixelScale;
const riderFeetY = (c, gR) => ((c.height - gR) / c.back * c.focalPx + c.horizonPx - c.pitchPx) * c.pixelScale;

const g = await load();
const G = g.raw;

// The poses that reach furthest: flips and airs, a boardslide across the rail, skis carving, a held brake.
const SCENES = ['flip', 'kicker-air', 'grind-boardslide', 'carve-ski', 'brake'];

describe('the rider on the GPU', () => {
 it('puts the feet where the 2D overlay drew them, the quad on whole pixels around the wipeout pivot', () => {
  G.scene('kicker-air');
  const camera = G.state().camera;
  const view = { W: 820, groundM: camera.height - 9, drawn: { x: camera.x + camera.dirX * camera.back,
   y: camera.y + camera.dirY * camera.back, z: 1.3 } };
  const side = riderBoxPx(riderMetrePx(camera) * RIDER_SCALE);
  const at = placeRider(view, camera, side, { left: 0, top: 0, x: 0, y: 0, f: 0 });
  assert.ok(Number.isInteger(at.left) && Number.isInteger(at.top), 'whole pixels: texels map one to one');
  assert.equal(at.left + at.x, view.W / 2);
  assert.ok(Math.abs(at.top + at.y - riderFeetY(camera, view.groundM)) < 1e-9);
  const pivotY = riderFeetY(camera, view.groundM) - view.drawn.z * riderMetrePx(camera) -
   WIPEOUT_PIVOT * riderMetrePx(camera) * RIDER_SCALE;
  assert.ok(Math.abs(at.top + side / 2 - pivotY) <= 1, 'the box is centred on the pivot');
  assert.ok(Math.abs(at.f - (camera.back - RIDER_SPRITE.DEPTH_BIAS_M)) < 1e-6, 'depth: the bias nearer the camera');
 });

 it('holds every pose, whatever way a wipeout turns it about the pivot', () => {
  let reach = 0; // rider m from the pivot, line widths included
  for (const name of SCENES) {
   G.scene(name);
   for (let i = 0; i < 6; i++) {
    g.frames(1);
    for (const it of G.debug.riderList()) {
     const shapes = it.kind === 'equip' ? it.shapes : [it];
     for (const sh of shapes) {
      for (const p of sh.pts || []) reach = Math.max(reach, Math.hypot(p[0], p[1] - WIPEOUT_PIVOT) + (sh.width || 0));
     }
    }
   }
  }
  assert.ok(reach > 1, `the poses were read (${reach} m)`);
  assert.ok(reach < RIDER_SPRITE.BOX_M, `${reach.toFixed(2)} m of ${RIDER_SPRITE.BOX_M}`);
 });

 it('writes the depth PROJECT_GLSL writes, clamped at the near plane', () => {
  for (const f of [1, 7, 40, 300]) {
   const z = ((FAR_M + NEAR_M) / (FAR_M - NEAR_M) * f - 2 * FAR_M * NEAR_M / (FAR_M - NEAR_M)) / f;
   assert.ok(Math.abs(ndcDepth(f) - z) < 1e-12, `f ${f}`);
  }
  assert.equal(ndcDepth(0.1), -1);
  assert.ok(ndcDepth(7) < ndcDepth(10), 'nearer is less');
 });
});

describe('the spray on the GPU', () => {
 it('fills one instance per puff in view, placed as the 2D overlay placed it, in the arrays it is given', () => {
  G.scene('brake'); // a skid: plenty of spray
  G.sim(0.3, 1 / 120);
  g.frames(1);
  const camera = G.state().camera;
  const live = G.particles(); // copies, without the plume size r: drawn as plain puffs (r 1)
  const n = live.length;
  assert.ok(n > 10, `${n} particles`);
  const pool = { count: n, x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n),
   t: new Float64Array(n), life: new Float64Array(n), r: new Float64Array(n) };
  live.forEach((p, i) => {
   pool.x[i] = p.x;
   pool.y[i] = p.y;
   pool.z[i] = p.z;
   pool.t[i] = p.t;
   pool.life[i] = p.life;
  });
  const puffs = new Float32Array(n * 4);
  const depths = new Float32Array(n);
  const terrain = { height: (x, y) => G.world.height(x, y) };
  const drawn = fillSpray(puffs, depths, pool, camera, terrain, 0.8, { X: 0, Y: 0, s: 0, f: 0, z: 0 });
  let k = 0;
  for (let i = 0; i < n; i++) {
   const P = G.debug.project(pool.x[i], pool.y[i], G.world.height(pool.x[i], pool.y[i]) + pool.z[i]);
   if (!P) continue;
   assert.ok(Math.abs(puffs[k * 4] - P.X) < 1e-3 && Math.abs(puffs[k * 4 + 1] - P.Y) < 1e-3, `puff ${i}`);
   assert.ok(puffs[k * 4 + 2] >= 1 && puffs[k * 4 + 3] > 0 && puffs[k * 4 + 3] <= 0.8);
   assert.ok(Math.abs(depths[k] - ndcDepth(P.f - RIDER_SPRITE.DEPTH_BIAS_M)) < 1e-6);
   k++;
  }
  assert.equal(drawn, k);
  assert.ok(k > 0, 'some puffs in view');
 });
});
