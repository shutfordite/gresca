// @areas view
// S4 F1: the rider is drawn at the same metres-to-pixels scale as the trees, poles and rails beside it, in every
// camera mode. The rider's px per metre comes from gl/gl-projection.js (the one place the draw, the GPU quad and the touch
// box read); the world's is measured through the façade (debug.project, the GL projection's mirror) on columns of a
// tree, a piste pole and a rail's height standing on the rider's own ground point.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from './harness.js';
import { createHangaLook } from '../src/view/look/hanga.js';
import { CAM_MODES } from '../src/core/config.js';
import { TREE_HEIGHT_M } from '../src/view/gl/tree-mesh.js';
import { RIDER_HEIGHT_M, RIDER_MODEL_HEIGHT_M, RIDER_DRAW_SCALE, riderModelPx } from '../src/view/gl/gl-projection.js';

const HANGA = createRequire(import.meta.url)('../art/gresca-hanga-spec.js');
const look = createHangaLook(HANGA);
const TOL = 0.05; // the brief: within 5%

// px tall the column of height h m on world point (x, y) is on the canvas, through the façade's projection.
function columnPx(D, x, y, ground, h) {
 return D.project(x, y, ground).Y - D.project(x, y, ground + h).Y;
}

describe('the rider is drawn at the world scale (F1)', () => {
 it('has one height in metres, the model it draws is that tall, at draw scale 1', () => {
  assert.equal(RIDER_MODEL_HEIGHT_M, HANGA.rider.height);
  assert.equal(RIDER_DRAW_SCALE, HANGA.rider.scale.drawScale);
  assert.equal(RIDER_HEIGHT_M, 1.76);
 });

 for (const mode of CAM_MODES) {
  it(`mode ${mode.id}: rider height over pole, tree and rail height is the world's ratio`, async () => {
   const h = await load();
   h.game.setCameraMode(mode.id);
   h.place({ s: 500, vx: 0, vy: 8 });
   h.sim(1);
   h.frames(60, 1 / 60);
   const D = h.raw.debug;
   const at = D.view(); // the rider's drawn ground point
   const ground = h.raw.world.height(at.x, at.y);
   const camera = h.state().camera;
   const riderPx = RIDER_MODEL_HEIGHT_M * riderModelPx(camera); // the standing model, as drawn
   const pole = look.park.pistePole.heightM;
   const rail = h.raw.world.rails.find((r) => r.t === 'rail').h;
   for (const [name, m] of [['pole', pole], ['tree', TREE_HEIGHT_M], ['rail', rail]]) {
    const ratio = riderPx / columnPx(D, at.x, at.y, ground, m);
    const want = RIDER_HEIGHT_M / m;
    assert.ok(Math.abs(ratio / want - 1) <= TOL, `${mode.id} ${name}: ${ratio.toFixed(3)} vs ${want.toFixed(3)}`);
   }
  });
 }
});
