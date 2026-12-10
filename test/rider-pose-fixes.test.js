// @areas view
// S3 pose tuning (round 5): the ski brake's legs are longer, the board's brake sits up off its knees, and the ski's
// flip tuck shows two legs and arms forward of the knees from behind. Measured on the live joints at fixed inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HANGA = require('../art/gresca-hanga-spec.js');
const RA = require('../art/gresca-rider-anim.js');

const DT = 1 / 60;
const HOLD_S = 1.5; // s, long enough for the pose weights and fixes to settle
const snow = (o = {}) => Object.assign({
  wiped: false, grinding: false, airborne: false, braking: false, approach: false, landed: false, impact: 0,
  speed: 8, edge: 0, skid: 0, riderSide: 1, feetAccelUp: 0, slopeDeg: 17, meanSlopeDeg: 17
}, o);
const hold = (rig, inp) => {
  const s = RA.create(rig);
  for (let t = 0; t < HOLD_S; t += DT) RA.update(s, inp, DT);
  return s;
};
const spec = (rig, pose) => HANGA.poseJoints(rig, pose, 'regular');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('ski brake legs are longer than the spec pose', () => {
  const s = hold('ski', snow({ braking: true, travelDir: 0, facing: 70 * Math.PI / 180 }));
  const base = spec('ski', s.pose === 'brakeR' ? 'brakeR' : 'brakeL');
  assert.ok(s.pose === 'brakeL' || s.pose === 'brakeR', s.pose);
  assert.ok(s.J.hipC[1] - s.J.ankL[1] >= base.hipC[1] - base.ankL[1] + 0.15, 'hips well above the feet');
  assert.ok(dist(s.J.hipL, s.J.kneeL) + dist(s.J.kneeL, s.J.ankL) >= 0.7, 'leg length (hip to knee to ankle), m');
});

test('board brake: hips up, knees bent forward but off the snow', () => {
  const s = hold('board', snow({ braking: true, travelDir: 0, facing: 90 * Math.PI / 180 }));
  const base = spec('board', s.pose);
  assert.ok(s.pose === 'brakeHeel' || s.pose === 'brakeToe', s.pose);
  assert.ok(s.J.hipC[1] >= base.hipC[1] + 0.1, 'hips up');
  assert.ok(s.J.kneeF[1] >= 0.4, 'knee clear of the snow, m');
  assert.ok(s.J.kneeF[0] < base.kneeF[0], 'knees less far over the toes than the spec pose');
});

test('ski flip tuck: knees apart, hands forward of the knees', () => {
  const s = hold('ski', snow({ airborne: true, flipRot: 0.3 }));
  const base = spec('ski', 'tuck');
  assert.equal(s.pose, 'tuck');
  assert.ok(s.J.kneeR[0] - s.J.kneeL[0] >= base.kneeR[0] - base.kneeL[0] + 0.15, 'knees apart, m');
  assert.ok(s.J.hanL[2] > s.J.kneeL[2] + 0.1 && s.J.hanR[2] > s.J.kneeR[2] + 0.1, 'hands forward of the knees');
});
