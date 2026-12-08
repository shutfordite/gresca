// @areas sim
// The ollie (sim/jump.js, OLLIE in sim/tuning.js): the jump control is a preload. A tap pops 1 x JUMP_SPEED, a full
// hold 1.15 x, a partial hold in between; the preload fills in 0.35 s and AnimInput.preload shows it. Then the crash
// impact: a drop of about 12 m onto the flat crashes, one of about 10 m does not. Fixed dt, on flat snow (step.js
// called directly, no input but the jump).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SIM_DT, JUMP_GRAVITY } from '../src/core/config.js';
import { createRng } from '../src/core/rng.js';
import { NO_TREES } from '../src/world/build.js';
import { Terrain } from '../src/world/terrain.js';
import { polylineCourseFromWorld } from '../src/world/polyline-course.js';
import { createRider, createSession, createSimState } from '../src/sim/state.js';
import { step } from '../src/sim/step.js';
import { createSpray } from '../src/sim/particles.js';
import { createAnimInput, animInput } from '../src/sim/anim-input.js';
import { createWorld, buildWorld } from '../src/world/build.js';
import { MAP_ROTATION_DEG } from './harness.js';
import { LANDING, OLLIE } from '../src/sim/tuning.js';

const JUMP_SPEED = 6.5; // m/s, an ollie from the snow (jump.js)
const NX = 30;
const NY = 200;
const X = 15;
const idle = { left: 0, right: 0, brake: 0, jump: 0, steer: 0, jumpHeld: false, jumpPressed: 0, flip: 0, spin: 0 };

// A flat world (cells 1 m) with a straight course down +y.
function flatWorld(profile = () => 0) {
 const data = new Float64Array(NX * NY);
 for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) data[y * NX + x] = 600 + profile(y);
 const terrain = Terrain.create({ base: Terrain.grid(data, NX, NY, 1), groomed: () => 1 });
 const course = polylineCourseFromWorld(Float64Array.of(X, 0, X, NY - 1), { width: 20, terrain });
 return { terrain, trees: NO_TREES, course };
}

function start(w, y = 10, speed = 5) {
 const rider = createRider();
 Object.assign(rider, { x: X, y, heading: Math.PI / 2, vy: speed });
 const session = createSession();
 session.phase = 'run';
 return { rider, session, state: createSimState(rider, session, createSpray(createRng(1))), w };
}

// Holds the jump for heldS (s), then lets go and rides until the first step in the air; returns the pop (m/s up
// at take-off, the first airborne vz plus one step of gravity) and the preload read through AnimInput at each
// step.
function pop(heldS) {
 const g = start(flatWorld());
 const out = createAnimInput();
 const preloads = [];
 const holdSteps = Math.round(heldS / SIM_DT);
 for (let i = 0; i < holdSteps + 5; i++) {
  const held = i < holdSteps;
  step(g.state, { ...idle, jump: i === 0 ? 1 : 0, jumpHeld: held }, g.w, SIM_DT);
  preloads.push(animInput(g.rider, g.session, g.w.course, out).preload);
  if (g.rider.z > 0) return { pop: g.rider.vz + JUMP_GRAVITY * SIM_DT, preloads };
 }
 assert.fail('never left the snow');
}

describe('the ollie preload', () => {
 it('a tap pops 1 x JUMP_SPEED', () => {
  assert.ok(Math.abs(pop(0.05).pop - JUMP_SPEED) < 0.05);
  assert.ok(Math.abs(pop(OLLIE.TAP_S).pop - JUMP_SPEED) < 0.05, 'a hold of TAP_S is still a tap');
 });

 it('a full hold pops 1.15 x JUMP_SPEED, however long it is held', () => {
  assert.ok(Math.abs(pop(OLLIE.FULL_S + SIM_DT).pop - 1.15 * JUMP_SPEED) < 0.05);
  assert.ok(Math.abs(pop(1).pop - 1.15 * JUMP_SPEED) < 0.05);
 });

 it('a partial hold pops in between, more for a longer one, from 0.6 x JUMP_SPEED', () => {
  const short = pop(0.15).pop;
  const half = pop(0.2).pop;
  const long = pop(0.3).pop;
  assert.ok(short > 0.6 * JUMP_SPEED && short < half && half < long && long < 1.15 * JUMP_SPEED,
   [short, half, long].join(' '));
  const expected = (s) => JUMP_SPEED * (OLLIE.POP_LO + (OLLIE.POP_HI - OLLIE.POP_LO) * s / OLLIE.FULL_S);
  assert.ok(Math.abs(half - expected(0.2)) < 0.1, `half hold ${half.toFixed(2)} vs ${expected(0.2).toFixed(2)}`);
 });

 it('fills in 0.35 s and AnimInput.preload shows it, 0..1, and 0 again in the air', () => {
  const { preloads } = pop(0.5);
  const full = preloads.findIndex((p) => p >= 1);
  assert.ok(Math.abs((full + 1) * SIM_DT - OLLIE.FULL_S) < 3 * SIM_DT, `full after ${(full + 1) * SIM_DT} s`);
  assert.ok(preloads.every((p, i) => p >= 0 && p <= 1 && (i === 0 || p >= preloads[i - 1] || p === 0)));
  assert.equal(preloads[preloads.length - 1], 0, 'dropped once the rider is in the air');
 });
});

describe('the crash impact', () => {
 // Drops the rider from `drop` m straight down onto the flat snow (JUMP_GRAVITY 15 m/s²: an impact of sqrt(30 drop)):
 // the impact and whether it crashed.
 const land = (drop) => {
  const g = start(flatWorld(), 20, 8);
  g.rider.z = drop;
  const events = [];
  for (let i = 0; i < Math.round(4 / SIM_DT); i++) events.push(...step(g.state, { ...idle }, g.w, SIM_DT));
  const hit = events.find((e) => e.type === 'land' || e.type === 'crash');
  return { impact: hit.speed, crashed: events.some((e) => e.type === 'crash') };
 };

 it('CRASH_IMPACT is 15 m/s: about 7.5 m onto the flat, so 9 m crashes and 6 m does not', () => {
  assert.equal(LANDING.CRASH_IMPACT, 15);
  const big = land(9);
  assert.ok(big.impact > LANDING.CRASH_IMPACT && big.crashed, `9 m: impact ${big.impact.toFixed(1)} m/s`);
  const ok = land(6);
  assert.ok(ok.impact < LANDING.CRASH_IMPACT && !ok.crashed, `6 m: impact ${ok.impact.toFixed(1)} m/s`);
 });

 it('a drop of 12 m crashes and one of 3 m is a clean landing', () => {
  assert.ok(land(12).crashed);
  assert.ok(!land(3).crashed);
 });
});

describe('AnimInput.approach before the play mountain\'s park jumps', () => {
 const world = createWorld({ rotationRad: MAP_ROTATION_DEG * Math.PI / 180, map: 'play' });
 buildWorld(world);
 const out = createAnimInput();
 // approach for a rider `before` m before the jump's lip along its takeoff line, `aside` m to the side, at speed m/s.
 const approach = (jump, before, aside = 0, speed = 10) => {
  const [a, lip] = jump.world;
  const len = Math.hypot(lip.x - a.x, lip.y - a.y);
  const ux = (lip.x - a.x) / len;
  const uy = (lip.y - a.y) / len;
  const rider = createRider();
  Object.assign(rider, { x: lip.x - ux * before - uy * aside, y: lip.y - uy * before + ux * aside,
   vx: ux * speed, vy: uy * speed, heading: Math.atan2(uy, ux) });
  return animInput(rider, createSession(), world.course, out).approach;
 };

 it('is true on the way in to every park jump, and not before, beside, past or slowly', () => {
  assert.ok(world.course.features.jumps.length >= 10);
  for (const j of world.course.features.jumps) {
   assert.equal(approach(j, 8), true, `${j.size} at s ${j.s}: 8 m before the lip`);
   assert.equal(approach(j, 40), false, 'far before it');
   assert.equal(approach(j, -3), false, 'past the lip');
   assert.equal(approach(j, 8, j.takeoff.width / 2 + 1), false, 'beside it');
   assert.equal(approach(j, 8, 0, 2), false, 'too slow to crouch');
  }
 });
});
