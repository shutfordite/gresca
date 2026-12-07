// @areas ui
// Grind names in the score popup (ui/trick-names.js, ui/hud.js). One ride through the façade on the play mountain
// shows the wiring: a rail's grindEnd names the grind with its length in the popup. The names themselves (by style and
// rig, the fallbacks, the combo) are direct calls of the naming functions and of the hud's popup and bus, because a
// ride per name cost 3 to 6 s each and showed nothing more. The rail is the park's (K1), read from the world the
// façade is built from. Deterministic: fixed dt.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, buildWorld } from '../src/world/build.js';
import { createEventBus, publish } from '../src/core/events.js';
import { createHud, popupText, subscribeHud } from '../src/ui/hud.js';
import { comboName, grindName, grindWithLength, trickName } from '../src/ui/trick-names.js';
import { MAP_ROTATION_DEG, load } from './harness.js';

const DT = 1 / 120;            // s, fixed step
const SPEED = 10;              // m/s onto the rail
const RAIL_MAX_S = 6;          // s, a ride is cut off here

const world = createWorld({ rotationRad: MAP_ROTATION_DEG * Math.PI / 180, map: 'play' });
buildWorld(world);
const [a, b] = world.course.features.rails[0].world; // a round rail, rode on from a ramp
const along = Math.atan2(b.y - a.y, b.x - a.x);      // rad, the rail's direction

// A new game on the play mountain: rides onto the rail lined up (a board's 50-50), off the other end. Returns the
// popup text without its points.
async function grind() {
 const g = await load({ map: 'play' });
 g.raw.start();
 g.raw.place({
  x: a.x + Math.cos(along) * 0.5, y: a.y + Math.sin(along) * 0.5,
  vx: Math.cos(along) * SPEED, vy: Math.sin(along) * SPEED, heading: along,
 });
 for (let n = 0; n < RAIL_MAX_S / DT && !g.raw.state().grinding; n++) g.raw.sim(DT);
 assert.ok(g.raw.state().grinding, 'rides onto the rail');
 for (let n = 0; n < RAIL_MAX_S / DT && g.raw.state().grinding; n++) g.raw.sim(DT);
 assert.ok(!g.raw.state().grinding, 'rides off the rail');
 return g.raw.state().popup.text.replace(/^\+\d+p /, '');
}

// A hud on a bus, as the game wires it, for a rider on `rig` (or no session yet): ends a grind of `style` over
// `dist` m and returns the hud.
function hudAfterGrind(rig, style, dist = 12) {
 const bus = createEventBus();
 const hud = createHud();
 hud.session = rig ? { rig } : null;
 subscribeHud(bus, hud);
 publish(bus, [{ type: 'grindEnd', style, dist }]);
 return hud;
}

describe('the score popup names grinds', () => {
 // Over 1 s: one game load and a real ride, the wiring the direct cases below skip.
 it('names a lined-up grind 50-50 with its length, on a board, from a ride', async () => {
  assert.match(await grind(), /^50-50 \d+ m$/);
 });

 it('names a grind by its style: 50-50, Boardslide or Lipslide on a board', () => {
  assert.deepEqual(['5050', 'boardslide', 'lipslide'].map((style) => grindName(style, 'board')),
   ['50-50', 'Boardslide', 'Lipslide']);
 });

 it('gives skis their own names', () => {
  assert.deepEqual(['5050', 'boardslide', 'lipslide'].map((style) => grindName(style, 'ski')),
   ['Straight slide', 'Frontside slide', 'Blindside slide']);
 });

 it('falls back: no style is a 50-50, an unknown style is a 50-50, an unknown rig is a board', () => {
  assert.equal(grindName(undefined, 'board'), '50-50');
  assert.equal(grindName('manual', 'ski'), 'Straight slide');
  assert.equal(grindName('lipslide', 'snowblade'), 'Lipslide');
  assert.equal(grindName(undefined, undefined), '50-50');
 });

 it('puts the length on the name, and none under a metre', () => {
  assert.equal(grindWithLength('50-50', 11.6), '50-50 12 m');
  assert.equal(grindWithLength('Lipslide', 0.4), 'Lipslide');
 });

 it('names the flip count past a quad as 5x, and no flip as nothing', () => {
  assert.equal(trickName(6, 0), '6x front flip');
  assert.equal(trickName(0, 360), '');
 });

 it('names a grind that leaves into a flip in one run of air as a combo', () => {
  assert.equal(comboName(grindName('5050', 'board'), trickName(2, 0)), '50-50 to Double front flip');
  assert.equal(comboName(grindName('boardslide', 'board'), trickName(-1, 0)), 'Boardslide to Backflip');
 });

 it('the hud names the grind by the session rig, a board without one, and pairs it with the flip', () => {
  assert.equal(popupText({ kind: 'rail', points: 28 }, hudAfterGrind('ski', 'lipslide').grind),
   '+28p Blindside slide 12 m');
  assert.equal(popupText({ kind: 'rail', points: 28 }, hudAfterGrind(null, 'lipslide').grind), '+28p Lipslide 12 m');
  assert.equal(popupText({ kind: 'air', points: 60, flips: -1, degrees: 0 }, hudAfterGrind('board', 'lipslide').grind),
   '+60p Lipslide to Backflip');
  assert.equal(popupText({ kind: 'air', points: 60, flips: -1, degrees: 0 }), '+60p Backflip', 'no grind: no combo');
 });
});
