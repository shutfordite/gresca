// @areas view
// Rider animation on a rail (K5): the slide poses, the lean into a bend, the balance wobble, the skier's turn to face
// down the rail, and the pose fixes for the toe-side brake and the ski brake. Pure module, fixed dt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HANGA = require('../art/gresca-hanga-spec.js');
const RA = require('../art/gresca-rider-anim.js');

const DT = 1 / 60;
const HALF_PI = Math.PI / 2;

// Rail input: travelling along +x; facing across it for a slide (nose left of travel), along it for 50-50.
const rail = (style, o = {}) => Object.assign({
 wiped: false, grinding: true, airborne: false, braking: false, approach: false, landed: false, impact: 0, speed: 8,
 edge: 0, skid: 0, riderSide: 1, feetAccelUp: 0, slopeDeg: 10, meanSlopeDeg: 10, grindStyle: style,
 grindLean: 0, grindBalance: 0, travelDir: 0, facing: style === '5050' ? 0 : HALF_PI,
}, o);
function run(s, inp, sec) {
 for (let t = 0; t < sec - 1e-9; t += DT) RA.update(s, typeof inp === 'function' ? inp(t) : inp, DT);
 return s;
}
// the largest distance (m) any joint is apart between two animations
const dist = (a, b) => Object.keys(a.J).reduce(
 (m, k) => Math.max(m, Math.hypot(...a.J[k].map((v, i) => v - b.J[k][i]))), 0);

for (const rig of ['board', 'ski']) {
 test(`${rig}: the three grinds are three different poses`, () => {
  const p = {};
  for (const st of ['5050', 'boardslide', 'lipslide']) p[st] = run(RA.create(rig), rail(st), 1.5);
  assert.ok(dist(p['5050'], p.boardslide) > 0.05, 'boardslide differs from 50-50');
  assert.ok(dist(p['5050'], p.lipslide) > 0.05, 'lipslide differs from 50-50');
  assert.ok(dist(p.boardslide, p.lipslide) > 0.05, 'lipslide differs from boardslide');
 });

 test(`${rig}: a slide eases in and the 50-50 returns`, () => {
  const s = run(RA.create(rig), rail('boardslide'), 1);
  assert.ok(s.slideB > 0.99);
  run(s, rail('5050'), 1);
  assert.ok(s.slideB === 0 && s.grindW > 0.99);
  run(s, { ...rail('5050'), grinding: false }, 1);
  assert.equal(s.grindW, 0);
 });

 test(`${rig}: leaning into a bend rolls the rider, to either side`, () => {
  const left = run(RA.create(rig), rail('5050', { grindLean: 0.5 }), 1.5);
  const right = run(RA.create(rig), rail('5050', { grindLean: -0.5 }), 1.5);
  assert.ok(left.roll > 8, 'left lean ' + left.roll);
  assert.ok(right.roll < -8, 'right lean ' + right.roll);
 });

 test(`${rig}: across the rail the lean shifts the body along the equipment instead of rolling it`, () => {
  const left = run(RA.create(rig), rail('boardslide', { grindLean: 0.5 }), 1.5);
  const right = run(RA.create(rig), rail('boardslide', { grindLean: -0.5 }), 1.5);
  assert.ok(Math.abs(left.roll) < 1 && Math.abs(right.roll) < 1);
  assert.ok(Math.abs(left.J.neck[2] - right.J.neck[2]) > 0.05, 'the upper body leans over the equipment');
 });

 test(`${rig}: off balance the arms wobble, centred they do not`, () => {
  const swing = (bal) => {
   const s = run(RA.create(rig), rail('5050', { grindBalance: bal }), 1);
   const k = rig === 'board' ? 'hanF' : 'hanL';
   let lo = 1e9, hi = -1e9;
   for (let i = 0; i < 40; i++) {
    RA.update(s, rail('5050', { grindBalance: bal }), DT);
    lo = Math.min(lo, s.J[k][0]);
    hi = Math.max(hi, s.J[k][0]);
   }
   return hi - lo;
  };
  assert.ok(swing(0) < 0.005, 'steady when centred');
  assert.ok(swing(0.9) > 0.08, 'wobbling near the drop-off');
 });

 test(`${rig}: balance tips the lean toward the side it drifts to`, () => {
  const s = run(RA.create(rig), rail('5050', { grindBalance: 0.8 }), 1.5);
  assert.ok(s.roll > 5, 'drifting left leans left ' + s.roll);
 });
}

test('a skier across the rail turns to face down it; a boarder, already facing along it, does not', () => {
 const ski = run(RA.create('ski'), rail('boardslide'), 1.5);
 const board = run(RA.create('board'), rail('boardslide'), 1.5);
 assert.ok(Math.abs(ski.twist) > 60, 'ski twist ' + ski.twist);
 assert.ok(Math.abs(board.twist) < 2, 'board twist ' + board.twist);
});

test('the board toe-side brake is raised off its kneeling pose, the ski brake lengthened', () => {
 const spec = (rig, pose) => HANGA.poseJoints(rig, pose, 'regular').hipC[1];
 const brake = (rig, side) => {
  const s = RA.create(rig);
  s.brakeSide = side; // as the animation sets it from the equipment's angle to travel
  return run(s, { speed: 6, braking: true, riderSide: 1 }, 1);
 };
 const toe = brake('board', 'toe');
 assert.equal(toe.pose, 'brakeToe');
 assert.ok(toe.J.hipC[1] > spec('board', 'brakeToe') + 0.05, 'hips above the spec pose');
 for (const [side, pose] of [['left', 'brakeL'], ['right', 'brakeR']]) {
  const ski = brake('ski', side);
  assert.equal(ski.pose, pose);
  assert.ok(ski.J.hipC[1] > spec('ski', pose) + 0.04, pose + ' hips above the spec pose');
 }
});
