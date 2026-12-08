// @areas sim
// Named scenes (src/scenes.js): every one loads through the façade at any map placement, lands in its state, is
// paused and deterministic.
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, buildWorld } from '../src/world/build.js';
import { load } from './harness.js';

const NAMES = ['ride-board', 'ride-ski', 'carve-board', 'carve-ski', 'brake',
 'switch-ski-left', 'switch-ski-right', 'kicker-air', 'flip', 'grind',
 'grind-boardslide', 'grind-lipslide', 'powder-deep', 'powder-deep-ski', 'behind-tree'];
// on the play mountain's park (map 'play')
const PARK_NAMES = ['park-jump-m', 'park-rail-kink', 'park-rail-second-seg', 'park-box'];
// The play mountain's park features, to check what a park scene picked by its kind and shape (the façade's course
// has no features; rail and jump order is the same at any rotation).
const playWorld = createWorld({ rotationRad: 0, map: 'play' });
buildWorld(playWorld);
const FEATURES = playWorld.course.features;
const ROTATIONS = [0, 37]; // deg: the default placement and an arbitrary one (always checked, with npm test alone)

// What each scene must show, as a check of the façade's state().
const EXPECT = {
 'ride-board': (s) => s.rig === 'board' && s.speed > 3 && s.z === 0,
 'ride-ski': (s) => s.rig === 'ski' && s.speed > 3 && s.z === 0,
 'carve-board': (s) => s.rig === 'board' && s.edge < -0.8 && s.skid === 0 && s.speed > 5 && s.z === 0,
 'carve-ski': (s) => s.rig === 'ski' && s.edge > 0.8 && s.skid === 0 && s.speed > 5 && s.z === 0,
 'brake': (s) => s.isBraking && s.speed > 3,
 'switch-ski-left': (s) => s.rig === 'ski' && s.isSwitch,
 'switch-ski-right': (s) => s.rig === 'ski' && s.isSwitch,
 'kicker-air': (s) => s.z >= 1 && s.fromKicker,
 'flip': (s) => s.z >= 2 && s.fromKicker,
 'grind': (s) => s.grinding,
 'grind-boardslide': (s) => s.grinding && s.grind.style === 'boardslide',
 'grind-lipslide': (s) => s.grinding && s.grind.style === 'lipslide',
 // bogged down in loose snow: the snow is deep (terrain.powder) and the equipment rides below its surface
 'powder-deep': (s) => s.rig === 'board' && s.snowDepth > 0.35 && s.sink > 0.3 && s.z === 0,
 'powder-deep-ski': (s) => s.rig === 'ski' && s.snowDepth > 0.35 && s.sink > 0.3 && s.z === 0,
 'behind-tree': (s) => s.rig === 'board' && s.speed > 2 && s.z === 0,
};

describe('scenes', () => {
 it('the scene list is the documented one', async () => {
  const g = await load();
  assert.deepEqual(g.raw.scenes().map((x) => x.name), [...NAMES, ...PARK_NAMES]);
  for (const x of g.raw.scenes()) assert.ok(x.note.length > 0, x.name + ' has a note');
 });

 // One game per rotation, every scene applied in turn: a scene sets the whole state it shows, so a fresh load per
 // scene (about 1 s each) proved nothing more. start() before each scene puts the game back to running, so a scene
 // that left the game unpaused would still fail its 'paused' check; the order test below proves no scene depends on
 // the one before it.
 for (const deg of ROTATIONS) {
  describe(`at map rotation ${deg} deg`, () => {
   let g;
   before(async () => { g = await load({ rotationDeg: deg }); });
   for (const name of NAMES) {
    it(`${name} loads paused, in its state`, () => {
     g.raw.start();
     assert.equal(g.state().phase, 'run', 'the game runs before the scene');
     const note = g.raw.scene(name);
     const s = g.state();
     assert.equal(note, g.raw.scenes().find((x) => x.name === name).note);
     assert.equal(s.phase, 'ready', 'paused');
     assert.ok(!s.crashed, 'not crashed');
     assert.ok(EXPECT[name](s), name + ' state: ' + JSON.stringify(s));
     g.frames(2);
     g.raf(1000);
     g.raf(2000); // a real browser frame two seconds on: a paused scene does not move
     assert.deepEqual(g.state().x, s.x);
     assert.deepEqual(g.state().y, s.y);
    });
   }
  });
 }

 // Over 1 s: two games and 24 scene run-ups, the least that shows forward and reversed orders agree.
 it('the same scene gives the same state every time, whatever scene came before', async () => {
  const a = await load();
  const b = await load();
  const forward = new Map();
  for (const name of NAMES) {
   a.raw.scene(name);
   forward.set(name, a.state());
  }
  for (const name of [...NAMES].reverse()) {
   b.raw.scene(name);
   assert.deepEqual(b.state(), forward.get(name), name);
  }
 });

 it('env.scene (the ?scene= parameter) opens the scene when the game boots', async () => {
  const g = await load({ scene: 'kicker-air' });
  assert.ok(EXPECT['kicker-air'](g.state()));
  assert.equal(g.state().phase, 'ready');
 });

 it('a tap on a ?scene= rides on from the scene; Drop in later starts from the top', async () => {
  const g = await load({ scene: 'kicker-air' });
  const held = g.state();
  g.el('c').fire('pointerdown', { clientX: 195, clientY: 600 });
  const on = g.state();
  assert.equal(on.phase, 'run');
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'heading']) assert.equal(on[k], held[k], k);
  g.el('c').fire('pointerdown', { clientX: 195, clientY: 600 }); // later taps are steering, not a restart
  assert.equal(g.state().x, held.x);
  g.el('go').fire('click'); // Drop in (after a finish or Back to menu) is a new run from the top
  assert.equal(g.state().z, 0);
  assert.ok(g.state().speed < held.speed);
 });

 it('without a scene the boot is the normal menu', async () => {
  const g = await load();
  assert.equal(g.state().speed, 0);
  assert.equal(g.state().z, 0);
 });

 it('an unknown scene throws and names the known ones', async () => {
  const g = await load();
  assert.throws(() => g.raw.scene('nope'), /unknown scene nope.*ride-board/);
  assert.throws(() => g.raw.scene('park-box'), /no park flatBox/, 'a park scene on the test slope, which has no park');
 });

 // Over 1 s: the park needs the play mountain, one load (0.7 s alone) that the three scenes share (0.3 s together).
 it('the park scenes put the rider on the M jump, the kinked rail (both segments) and the box', async () => {
  const g = await load({ map: 'play' });
  const maps = Object.fromEntries(g.raw.scenes().map((x) => [x.name, x.map]));
  assert.deepEqual(PARK_NAMES.map((name) => maps[name]), ['play', 'play', 'play', 'play'], 'what ?scene= builds');
  assert.equal(maps.grind, 'test');
  const course = g.raw.world.course;
  const where = (name) => {
   g.raw.scene(name);
   const s = g.raw.state(); // world metres, as the course projects them
   assert.equal(s.phase, 'ready', name + ' paused');
   assert.ok(!s.crashed, name + ' not crashed');
   return { s, p: course.project(s.x, s.y) };
  };
  const jump = where('park-jump-m');
  assert.ok(jump.s.z === 0 && jump.s.speed > 15, 'on the snow at about the M jump\'s design speed: ' + jump.s.speed);
  assert.ok(jump.p.s > 875 && jump.p.s < 884, 'between 0 and 9 m before the first M lip (s 884 m): ' + jump.p.s);
  assert.ok(Math.abs(jump.p.d) < 0.5, 'on the jump\'s line (d 0): ' + jump.p.d);
  const lip = FEATURES.jumps.find((j) => j.s >= jump.p.s); // the jump the rider faces
  assert.equal(lip.size, 'm', 'faces an M jump');
  const kink = where('park-rail-kink');
  assert.ok(kink.s.grinding && kink.s.grind.feature, 'grinding a park feature');
  assert.equal(kink.s.grind.seg, 0, 'on its first segment');
  const kinked = FEATURES.rails[kink.s.grind.rail];
  assert.deepEqual([kinked.profile, kinked.points.length], ['rail', 4], 'a rail with three segments');
  assert.equal(kink.s.grind.kinks, 0, 'before its first kink');
  const second = where('park-rail-second-seg');
  assert.ok(second.s.grinding && second.s.grind.feature, 'grinding on the second segment');
  assert.equal(second.s.grind.rail, kink.s.grind.rail, 'the same rail');
  assert.equal(second.s.grind.seg, 1, 'on the second segment');
  assert.deepEqual([FEATURES.rails[second.s.grind.rail].profile, FEATURES.rails[second.s.grind.rail].points.length],
   ['rail', 4], 'a rail with three segments');
  const box = where('park-box');
  assert.ok(box.s.grinding && box.s.grind.feature, 'grinding a park feature');
  assert.equal(FEATURES.rails[box.s.grind.rail].profile, 'box', 'a box, not a rail');
  assert.equal(FEATURES.rails[box.s.grind.rail].points.length, 2, 'a straight one');
  assert.equal(box.s.grind.seg, 0, 'on its only segment');
 });
});
