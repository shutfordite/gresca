// @areas input
// Spike S1: analog touch steering (?spike=analog, ?spike=analog2) through the page's real touch handlers; without the
// flag the steer is what it was (0 or +-1). The numbers are the tunables' values (end of src/input/bindings.js).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './harness.js';

const W = 390;   // the test canvas's width, CSS px
const HW = W / 2;
const Y = 200;   // above the rider, so a touch there steers

const touch = (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, timeStamp: 0 });
const down = (g, x, id = 1, y = Y) => g.el('c').fire('pointerdown', touch(id, x, y));
const move = (g, x, id = 1, y = Y) => g.el('c').fire('pointermove', touch(id, x, y));
const up = (g, id = 1) => g.el('c').fire('pointerup', { pointerId: id, timeStamp: 0 });
// The edge angle (rad, - when turning right) after holding the finger for a second on a slow slope: it tips toward
// the steer's target, so its size shows the steer (the façade does not expose input.steer).
async function edgeHeld(spike, fingers) {
 const g = await load({ spike });
 g.start();
 g.resetInput();
 g.place({ s: 500, vx: 0, vy: 3 });
 fingers(g);
 g.step(1);
 return Math.abs(g.state().edge);
}

// A game with the given spike, on the slope with no finger down.
async function ride(spike) {
 const g = await load({ spike });
 g.start();
 g.resetInput();
 return g;
}

describe('analog steer spike', () => {
 it('without the flag a slide changes nothing: the edge is the full one', async () => {
  const full = await edgeHeld('', (g) => down(g, HW + 20));
  const slid = await edgeHeld('', (g) => { down(g, HW + 20); move(g, HW + 90); });
  assert.ok(full > 0.1);
  assert.equal(slid, full);
 });

 it('analog: a held finger steers gently, a slide to full; two halves still jump', async () => {
  const full = await edgeHeld('', (g) => down(g, HW + 20));
  const held = await edgeHeld('analog', (g) => down(g, HW + 20));
  const slid = await edgeHeld('analog', (g) => { down(g, HW + 20); move(g, HW + 20 + 70); });
  assert.ok(held > 0.2 * full && held < 0.5 * full, `held ${held} of ${full}`);
  assert.ok(Math.abs(slid - full) < 1e-6);
  const g = await ride('analog');
  down(g, HW + 20);
  down(g, 50, 2); // the other half too: a jump request
  assert.equal(g.state().input.jump, 1);
 });

 it('analog: the steer is continuous across the dead-zone edge', async () => {
  // The edge follows the steer; 5 and 7 px are either side of the 6 px dead zone: no step (steer differs < 0.05).
  const lo = await edgeHeld('analog', (g) => { down(g, HW + 20); move(g, HW + 25); });
  const hi = await edgeHeld('analog', (g) => { down(g, HW + 20); move(g, HW + 27); });
  const full = await edgeHeld('', (g) => down(g, HW + 20));
  assert.ok(lo > 0.2 * full);
  assert.ok(Math.abs(hi - lo) < 0.05 * full, `lo ${lo} hi ${hi} full ${full}`);
 });

 it('analog: a look-back finger does not steer', async () => {
  const g = await ride('analog');
  down(g, HW + 20);
  move(g, HW + 20, 1, Y - 80);
  assert.equal(g.state().input.lookBack, 1);
  assert.equal(g.state().input.right, 0); // right follows the analog steer: 0 for a look-back finger
 });

 it('analog2: where the finger is sets the steer; the centre line is no steer', async () => {
  const full = await edgeHeld('', (g) => down(g, HW + 20));
  const near = await edgeHeld('analog2', (g) => down(g, HW + 0.1 * W)); // 0.1 / 0.35 of full
  const far = await edgeHeld('analog2', (g) => down(g, HW + 0.4 * W));
  const centre = await edgeHeld('analog2', (g) => down(g, HW));
  assert.ok(near > 0.15 * full && near < 0.4 * full, `near ${near} of ${full}`);
  assert.ok(Math.abs(far - full) < 1e-6);
  assert.ok(centre < 1e-6, `centre ${centre}`);
 });
});
