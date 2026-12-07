// @areas view
// The ollie preload crouch (AnimInput.preload) and the animation's own scratch state: no new joints per frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const RA = require('../art/gresca-rider-anim.js');
const DT = 1 / 60;

const snow = (o = {}) => Object.assign({ wiped: false, grinding: false, airborne: false, braking: false,
  approach: false, landed: false, impact: 0, speed: 12, edge: 0, skid: 0, riderSide: 1, feetAccelUp: 0,
  slopeDeg: 17, meanSlopeDeg: 17 }, o);
function run(s, inp, sec) {
  for (let t = 0; t < sec - 1e-9; t += DT) RA.update(s, inp, DT);
  return s;
}

for (const rig of ['ski', 'board']) {
  test(`${rig}: a full preload lowers the hips and bends the knees, a half one is in between`, () => {
    const hipY = (preload) => run(RA.create(rig), snow({ preload }), 2).J.hipC[1];
    const kneeY = (preload) => run(RA.create(rig), snow({ preload }), 2).J[rig === 'ski' ? 'kneeL' : 'kneeF'][1];
    assert.ok(hipY(1) < hipY(0) - 0.05, 'hips drop at preload 1');
    assert.ok(hipY(0.5) < hipY(0) && hipY(0.5) > hipY(1), 'in between at 0.5');
    assert.ok(kneeY(1) < kneeY(0), 'knees drop with them');
  });

  test(`${rig}: preload 0, or none, leaves the pose as it was`, () => {
    const a = run(RA.create(rig), snow({ preload: 0 }), 1.5);
    const b = run(RA.create(rig), snow(), 1.5);
    assert.deepEqual(a.J, b.J);
  });

  test(`${rig}: the crouch is only on the snow: not in the air or on a rail`, () => {
    for (const o of [{ airborne: true }, { grinding: true, grindStyle: '5050' }]) {
      const a = run(RA.create(rig), snow({ ...o, preload: 1 }), 1.5);
      const b = run(RA.create(rig), snow({ ...o, preload: 0 }), 1.5);
      assert.deepEqual(a.J, b.J);
    }
  });

  test(`${rig}: a frame reuses the state's joints (no new arrays per frame)`, () => {
    const s = RA.create(rig);
    run(s, snow({ edge: 0.5, speed: 20 }), 1);
    const joints = s.J;
    const hip = s.J.hipC;
    RA.update(s, snow({ edge: -0.5, speed: 20, approach: true }), DT);
    assert.equal(s.J, joints);
    assert.equal(s.J.hipC, hip);
  });
}
