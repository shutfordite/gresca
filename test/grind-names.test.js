// @areas ui
// Grind names in the score popup (ui/trick-names.js, ui/hud.js), through the façade on the play mountain: a rail's
// grindEnd names the grind by style and rig with its length, and a grind that leaves into a flip in one run of air is
// a combo ('Boardslide to Backflip'). The rail is the park's (K1), read from the world the façade is built from.
// Deterministic: fixed dt.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, buildWorld } from '../src/world/build.js';
import { MAP_ROTATION_DEG, load } from './harness.js';

const DT = 1 / 120;            // s, fixed step
const SPEED = 10;              // m/s onto the rail
const FULL_TURN = 2 * Math.PI; // rad
const RAIL_MAX_S = 6;          // s, a ride is cut off here
const AIR_MAX_S = 4;           // s, the air after the rail is cut off here
const SIDE_M = 0.2;            // m off the rail's line, to the side the rider comes from
const COMBO_AIR_S = 1;         // s of air counted by the time the flip lands

const world = createWorld({ rotationRad: MAP_ROTATION_DEG * Math.PI / 180, map: 'play' });
buildWorld(world);
const [a, b] = world.course.features.rails[0].world; // a round rail, rode on from a ramp
const along = Math.atan2(b.y - a.y, b.x - a.x);      // rad, the rail's direction

// A new game on the play mountain on `rig`: rides onto the rail with the board `across` rad off its line, from
// `side` (+1 left, -1 right), off the other end, then turns `flip` flips (+ front) in the air if asked. Returns the
// popup text without its points.
async function grind({ rig = 'board', across = 0, side = 0, flip = 0 } = {}) {
 const g = await load({ map: 'play' });
 if (rig === 'ski') g.el('ps').fire('click');
 g.raw.start();
 g.raw.place({
  x: a.x + Math.cos(along) * 0.5 - Math.sin(along) * side * SIDE_M,
  y: a.y + Math.sin(along) * 0.5 + Math.cos(along) * side * SIDE_M,
  vx: Math.cos(along) * SPEED, vy: Math.sin(along) * SPEED, heading: along + across,
 });
 for (let n = 0; n < RAIL_MAX_S / DT && !g.raw.state().grinding; n++) g.raw.sim(DT);
 assert.ok(g.raw.state().grinding, 'rides onto the rail');
 for (let n = 0; n < RAIL_MAX_S / DT && g.raw.state().grinding; n++) g.raw.sim(DT);
 assert.ok(!g.raw.state().grinding, 'rides off the rail');
 if (flip) {
  g.raw.set({ flipRot: flip * FULL_TURN, airTime: COMBO_AIR_S });
  for (let n = 0; n < AIR_MAX_S / DT && g.raw.state().z > 0; n++) g.raw.sim(DT);
  assert.equal(g.raw.state().crashes, 0, 'a clean landing');
 }
 return g.raw.state().popup.text.replace(/^\+\d+p /, '');
}

describe('the score popup names grinds', () => {
 it('names a lined-up grind 50-50 with its length, on a board', async () => {
  assert.match(await grind(), /^50-50 \d+ m$/);
 });

 it('names a grind across the rail Boardslide or Lipslide, by the side it came on', async () => {
  const names = [await grind({ across: Math.PI / 2, side: 1 }), await grind({ across: Math.PI / 2, side: -1 })]
   .map((text) => text.replace(/ \d+ m$/, ''));
  assert.deepEqual(names, ['Lipslide', 'Boardslide']);
 });

 it('gives skis their own names', async () => {
  assert.match(await grind({ rig: 'ski' }), /^Straight slide \d+ m$/);
 });

 it('names a grind that leaves into a flip in one run of air as a combo', async () => {
  assert.equal(await grind({ flip: 2 }), '50-50 to Double front flip');
  assert.match(await grind({ across: Math.PI / 2, side: -1, flip: -1 }), /^Boardslide to Backflip$/);
 });
});
