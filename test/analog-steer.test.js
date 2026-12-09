// @areas input
// Spike S1: analog touch steering (?spike=analog, ?spike=analog2) through createInput and the touch handlers; without
// the flag the output is what it was (0 or +-1).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInput, pointerDown, pointerMove, pointerUp, keyDown } from '../src/input/input.js';
import { ANALOG_HOLD, ANALOG_FULL_PX, ANALOG2_FULL_FRAC } from '../src/input/bindings.js';

const HW = 400; // half the canvas width, CSS px

describe('analog steer spike', () => {
 it('without the flag a slide changes nothing: steer is 0 or +-1', () => {
  const input = createInput();
  pointerDown(input, 1, 600, 300, HW);
  pointerMove(input, 1, 640, 300, HW);
  assert.equal(input.steer, 1);
  assert.equal(input.right, 1);
  pointerUp(input, 1);
  pointerDown(input, 2, 100, 300, HW);
  assert.equal(input.steer, -1);
 });

 it('analog: a held finger steers gently, a slide sets the steer, two halves still jump', () => {
  const input = createInput({ spike: 'analog' });
  pointerDown(input, 1, 600, 300, HW);
  assert.equal(input.steer, ANALOG_HOLD);
  pointerMove(input, 1, 600 + 38, 300, HW); // slid 38 px of the 6..70 ramp
  assert.ok(input.steer > 0.4 && input.steer < 0.6, `steer ${input.steer}`);
  pointerMove(input, 1, 600 + ANALOG_FULL_PX, 300, HW);
  assert.equal(input.steer, 1);
  pointerMove(input, 1, 600 - 40, 300, HW); // slid back past the touchdown point: the other way
  assert.ok(input.steer < 0 && input.left === 1 && input.right === 0);
  pointerDown(input, 2, 100, 300, HW); // a finger on the other half: both, steer 0, jump
  assert.equal(input.steer, 0);
  assert.equal(input.both, true);
  assert.equal(input.jump, 1);
  pointerUp(input, 2);
  pointerUp(input, 1);
  assert.equal(input.steer, 0);
 });

 it('analog: a key still steers fully, and a look-back finger does not steer', () => {
  const input = createInput({ spike: 'analog' });
  keyDown(input, 'ArrowLeft');
  assert.equal(input.steer, -1);
  const look = createInput({ spike: 'analog' });
  pointerDown(look, 1, 600, 300, HW);
  pointerMove(look, 1, 600, 200, HW);
  assert.equal(look.lookBack, 1);
  assert.equal(look.steer, 0);
 });

 it('analog2: the steer follows the distance from the centre line', () => {
  const input = createInput({ spike: 'analog2' });
  pointerDown(input, 1, HW + 0.175 * 2 * HW, 300, HW); // half way to full
  assert.ok(Math.abs(input.steer - 0.5) < 1e-9);
  pointerMove(input, 1, HW + ANALOG2_FULL_FRAC * 2 * HW + 50, 300, HW);
  assert.equal(input.steer, 1);
  pointerMove(input, 1, HW, 300, HW); // on the centre line: no steer at all, not the digital fallback
  assert.equal(input.steer, 0);
  assert.equal(input.left + input.right, 0);
  pointerMove(input, 1, 100, 300, HW);
  assert.ok(input.steer < -0.8);
 });

 it('both variants: two fingers in the air still flip with steer 0', () => {
  for (const spike of ['analog', 'analog2']) {
   const input = createInput({ spike });
   input.air = true;
   pointerDown(input, 1, 100, 300, HW);
   pointerDown(input, 2, 700, 300, HW);
   pointerMove(input, 1, 100, 200, HW);
   pointerMove(input, 2, 700, 200, HW);
   assert.ok(input.flip > 0, spike);
   assert.equal(input.steer, 0, spike);
  }
 });
});
