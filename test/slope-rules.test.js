// @areas world
// Steepness and data defects as terrain rules (C4c, R5; world/slope-rules.js): classes, spike repair, the talus rule,
// the validator's counts per class, and El Tarter's real cliffs before and after.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
 STEEP_DEG, CLIFF_DEG, SLOPE_CLASS, classifyGrid, repairSpikes, easeCliffs, applySlopeRules, createSlopeClassLookup,
} from '../src/world/slope-rules.js';
import { createMapFrame } from '../src/world/map-frame.js';
import { validateTerrain } from '../src/world/map-file/validate.js';
import { decodeHeights } from '../src/world/map-file/format.js';

const NX = 40;
const NY = 40;
const CELL_M = 10; // m
const rise = (deg) => Math.tan(deg * Math.PI / 180) * CELL_M; // m of height per cell for a slope of deg

// A grid sloping down towards +x at `deg` (m).
function plane(deg) {
 const h = new Float32Array(NX * NY);
 for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = 1000 - i * rise(deg);
 return h;
}

// A gentle 20 deg plane with a sheer drop of `drop` m between columns 20 and 21.
function plainWithCliff(drop) {
 const h = plane(20);
 for (let j = 0; j < NY; j++) for (let i = 21; i < NX; i++) h[j * NX + i] -= drop;
 return h;
}

describe('slope classes', () => {
 it('counts rideable, steep and cliff samples by their central-difference slope', () => {
  const at = (deg) => classifyGrid(plane(deg), NX, NY, CELL_M);
  assert.equal(at(STEEP_DEG - 2).steep + at(STEEP_DEG - 2).cliff, 0);
  assert.equal(at(STEEP_DEG + 2).steep, (NX - 2) * (NY - 2));
  assert.equal(at(CLIFF_DEG + 2).cliff, (NX - 2) * (NY - 2));
  assert.ok(Math.abs(at(50).maxDeg - 50) < 0.01);
 });

 it('writes a class grid whose border copies the inside', () => {
  const classes = new Uint8Array(NX * NY);
  classifyGrid(plane(50), NX, NY, CELL_M, classes);
  assert.ok(classes.every((c) => c === SLOPE_CLASS.CLIFF));
 });
});

describe('spikes and pits', () => {
 it('repairs an isolated spike and pit and leaves a real cliff alone', () => {
  const h = plainWithCliff(60);
  const cliff = Float32Array.from(h);
  h[10 * NX + 5] += 80; // a spike (m)
  h[30 * NX + 8] -= 80; // a pit
  assert.equal(repairSpikes(h, NX, NY, CELL_M), 2);
  const clean = plainWithCliff(60);
  for (let k = 0; k < h.length; k++) assert.ok(Math.abs(h[k] - clean[k]) < rise(20) + 0.01, 'sample ' + k);
  assert.equal(repairSpikes(cliff, NX, NY, CELL_M), 0, 'a 60 m cliff face is real, not a spike');
 });
});

describe('the talus rule', () => {
 it('eases a sheer face into a ramp, keeps the volume and leaves the gentle ground alone', () => {
  const h = plainWithCliff(40);
  const before = Float32Array.from(h);
  const volume = (a) => a.reduce((sum, v) => sum + v, 0);
  assert.ok(classifyGrid(h, NX, NY, CELL_M).cliff > 0);
  easeCliffs(h, NX, NY, CELL_M);
  const after = classifyGrid(h, NX, NY, CELL_M);
  assert.equal(after.cliff, 0, 'no cliff sample is left');
  assert.ok(after.maxDeg < CLIFF_DEG, 'steepest ' + after.maxDeg);
  assert.ok(Math.abs(volume(h) - volume(before)) < 1, 'volume kept');
  assert.equal(h[5 * NX + 3], before[5 * NX + 3], 'far from the face nothing moves');
 });

 it('does nothing to ground that has no cliff', () => {
  const rules = applySlopeRules(plane(30), NX, NY, CELL_M);
  assert.equal(rules.passes, 0);
  assert.equal(rules.spikes, 0);
  assert.equal(rules.after.cliff, 0);
 });

 it('answers the class at a world point, through the map frame', () => {
  const frame = createMapFrame({ originX: 500, originY: 200, rotation: 0.6 });
  const classes = new Uint8Array(NX * NY);
  classes[12 * NX + 7] = SLOPE_CLASS.CLIFF;
  const classAt = createSlopeClassLookup(classes, NX, NY, CELL_M, frame);
  const p = frame.toWorld(7 * CELL_M + 2, 12 * CELL_M - 3, { x: 0, y: 0 });
  assert.equal(classAt(p.x, p.y), SLOPE_CLASS.CLIFF);
  assert.equal(classAt(p.x + 400, p.y), SLOPE_CLASS.RIDEABLE);
 });
});

// El Tarter's real DEM has 60 deg faces (the bake warned about them). This reads the 1.5 MB file and runs the rules over
// its 490 000 samples, about 0.3 s, which is the load cost this test also guards by running it.
describe('El Tarter', () => {
 const text = fs.readFileSync(new URL('../maps/el-tarter.terrain.json', import.meta.url), 'utf8');
 const { stats, warnings } = validateTerrain(text);

 it('the validator counts samples per class and says what the loader does about the cliffs', () => {
  assert.ok(stats.cliff > 0 && stats.steep > stats.cliff && stats.rideable > stats.steep);
  assert.equal(stats.rideable + stats.steep + stats.cliff, 699 * 699);
  assert.ok(warnings.some((w) => /cliff sample\(s\) over 45 deg/.test(w)), warnings.join('; '));
 });

 it('the rules leave under an eighth of the cliff samples and no face steeper than 47 deg', () => {
  const file = JSON.parse(text);
  const rules = applySlopeRules(decodeHeights(file), file.grid.nx, file.grid.ny, file.grid.cellM);
  // the validator counts in doubles, the loader in Float32: a handful of samples sit on the 45 deg line
  assert.ok(Math.abs(rules.before.cliff - stats.cliff) < 10, 'the class grid is of the file as baked');
  assert.ok(rules.after.cliff * 8 < rules.before.cliff, 'cliffs left ' + rules.after.cliff + ' of ' + rules.before.cliff);
  assert.ok(rules.after.maxDeg < 47, 'steepest ' + rules.after.maxDeg);
  assert.equal(rules.spikes, 0, 'the bake already removed the spikes');
 });
});
