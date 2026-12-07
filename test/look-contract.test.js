// @areas view
// The Look contract (P4, src/view/look/look.js): the Hanga look resolves every role, projects every rig, pose, yaw
// and pitch to finite points, keeps the colour map's tone, reads the camera framing live, and validateLook() rejects
// a broken look. The S3/S4 seam: S4 draws only what Look.rider.project returns.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHangaLook } from '../src/view/look/hanga.js';
import { validateLook, isColour, hexRgb, cssRgb, cssRgba } from '../src/view/look/look.js';
import { load } from './harness.js';

const require = createRequire(import.meta.url);
const HANGA = require('../art/gresca-hanga-spec.js');
const RA = require('../art/gresca-rider-anim.js');
const look = createHangaLook(HANGA, RA);

const YAWS = [0, 45, 90, 135, 180, 225, 270, 315]; // deg
const PITCHES = [null, 6, 20, 45]; // deg the camera looks down; null: the look's default
const STANCES = { ski: ['regular'], board: ['regular', 'goofy'] };

// Every number under v (draw-list points, widths, depths), with its path, and every 'colour' field.
function walk(v, path, nums, colours) {
 if (typeof v === 'number') nums.push([path, v]);
 else if (Array.isArray(v)) v.forEach((w, i) => walk(w, path + '[' + i + ']', nums, colours));
 else if (v && typeof v === 'object') {
  for (const [k, w] of Object.entries(v)) {
   if (k === 'colour') colours.push([path + '.colour', w]);
   walk(w, path + '.' + k, nums, colours);
  }
 }
}

// The draw list's problems: non-finite numbers, item points that are not [x, y], colours the look does not know.
function listProblems(list, where) {
 const bad = [];
 if (!Array.isArray(list) || list.length === 0) return [where + ': empty list'];
 const nums = [];
 const colours = [];
 walk(list, '', nums, colours);
 for (const [p, n] of nums) if (!Number.isFinite(n)) bad.push(where + p + ' = ' + n);
 for (const it of list) {
  for (const pt of it.pts || [it.c]) if (!Array.isArray(pt) || pt.length < 2) bad.push(where + ' ' + it.id + ' point');
 }
 for (const [p, role] of colours) {
  try {
   if (!isColour(look.colour(role))) bad.push(where + p + ' ' + role);
  } catch (e) {
   bad.push(where + p + ' ' + e.message);
  }
 }
 return bad;
}

describe('the Hanga look', () => {
 it('validates, and names its spec version', () => {
  assert.equal(validateLook(look), look);
  assert.equal(look.version, 'hanga-' + HANGA.version);
  assert.ok(Object.isFrozen(look) && Object.isFrozen(look.sprites) && Object.isFrozen(look.sky.stops));
 });

 it('resolves every role to a colour, the spec palette to the spec value, and throws on an unknown role', () => {
  for (const r of look.roles) assert.ok(isColour(look.colour(r)), r + ': ' + look.colour(r));
  for (const [r, hex] of Object.entries(HANGA.palette)) assert.equal(look.colour(r), hex);
  assert.throws(() => look.colour('notARole'), /unknown colour role notARole/);
 });

 it('resolves sky, fog and sprites from the spec where the spec has them', () => {
  assert.deepEqual(look.sky.stops.map((s) => [s[0], s[1]]), HANGA.sky.stops.map((s) => [s[0], HANGA.colour(s[1])]));
  assert.equal(look.sky.sun.colour, HANGA.colour(HANGA.sky.sun.colour));
  assert.equal(look.sky.sun.azimuthDeg, HANGA.maps.procedural.sun.azimuthDeg);
  assert.deepEqual([...look.fog.rgb], HANGA.terrain.fog.rgb);
  assert.equal(look.fog.amount(120, 300), HANGA.fogAmount(120, 300));
  assert.deepEqual([...look.sprites.tree.rgb], hexRgb(look.sprites.tree.colour));
  assert.equal(look.rider.keylineM, HANGA.rider.widths.keyline);
  assert.equal(look.rider.stanceStorageKey, 'gresca-stance');
  assert.deepEqual(look.rider.poses, { ski: HANGA.rider.poseOrder.ski, board: HANGA.rider.poseOrder.board });
 });

 it('projects every rig × pose × 8 yaws × pitch (both board stances) to finite points and known colours', () => {
  const bad = [];
  let n = 0;
  for (const rig of ['ski', 'board']) {
   for (const pose of look.rider.poses[rig]) {
    for (const yawDeg of YAWS) {
     for (const pitchDeg of PITCHES) {
      for (const stance of STANCES[rig]) {
       const where = `${rig}/${pose}/yaw ${yawDeg}/pitch ${pitchDeg}/${stance}`;
       bad.push(...listProblems(look.rider.project(rig, pose, { yawDeg, pitchDeg, stance }), where));
       n++;
      }
     }
    }
   }
  }
  assert.deepEqual(bad.slice(0, 10), []);
  assert.equal(n, (13 + 11 * 2) * YAWS.length * PITCHES.length);
 });

 it('projects a live animation state exactly as RiderAnim.project does (the game\'s rider)', () => {
  for (const rig of ['ski', 'board']) {
   const s = RA.create(rig);
   for (const yawDeg of YAWS) {
    const got = look.rider.project(rig, s, { yawDeg, pitchDeg: null, stance: 'regular' });
    assert.deepEqual(listProblems(got, rig + ' live'), []);
    assert.deepEqual(got, RA.project(s, yawDeg, null, 'regular'));
   }
   assert.throws(() => look.rider.project(rig === 'ski' ? 'board' : 'ski', s, { yawDeg: 0, pitchDeg: null }),
    /not (ski|board)/);
  }
  const still = createHangaLook(HANGA);
  assert.throws(() => still.rider.project('ski', RA.create('ski'), { yawDeg: 0 }), /needs RiderAnim/);
  assert.ok(still.rider.project('ski', 'ride', { yawDeg: 0, pitchDeg: null }).length > 0, 'named poses need no RA');
 });

 it('keeps the colour map\'s snow tone exactly (shade + sun + groomed, corduroy, mixed toward rock)', () => {
  // The colour map's tone before P4 (view/colour-map.js paintSnow), written out to pin it until D2 replaces it.
  const before = (lit, m, wave, rk) => {
   let r = 170 + lit * 74 + m * 6;
   let g = 168 + lit * 78 + m * 6;
   let b = 214 + lit * 38 + m * 4;
   if (m > 0) {
    const st = 1 + 0.045 * m * wave;
    r *= st;
    g *= st;
    b *= st;
   }
   return [r + (118 - r) * rk, g + (120 - g) * rk, b + (130 - b) * rk];
  };
  const out = [0, 0, 0];
  for (const lit of [0, 0.3, 1]) for (const m of [0, 0.5, 1]) for (const wave of [-1, 0.7]) for (const rk of [0, 0.4]) {
   assert.equal(look.terrainTone(lit, m, wave, rk, out), out);
   assert.deepEqual(out, before(lit, m, wave, rk));
  }
 });

 it('shades hollows darker and bluer than ridges, and grains powder more than the groomed piste', () => {
  const tone = (lit, m, cavity, grain) => look.terrainTone(lit, m, 0, 0, [0, 0, 0], cavity, grain);
  for (const lit of [0, 0.5, 1]) {
   const flat = tone(lit, 0, 0, 0);
   const hollow = tone(lit, 0, 1, 0);
   const ridge = tone(lit, 0, -1, 0);
   for (let i = 0; i < 3; i++) assert.ok(hollow[i] < flat[i] && flat[i] < ridge[i], `channel ${i} at lit ${lit}`);
   assert.ok(flat[0] - hollow[0] > flat[2] - hollow[2], 'a hollow is bluer: red falls more than blue');
  }
  const swing = (m) => tone(1, m, 0, 1)[1] - tone(1, m, 0, -1)[1];
  assert.ok(swing(0) > 0 && swing(1) > 0, 'grain brightens at +1, darkens at -1');
  assert.ok(swing(1) < swing(0) / 2, 'the groomed piste keeps less grain than powder');
 });

 it('reads the camera framing from the spec at each use (tuning slopeFollow while a game runs)', () => {
  const H = require('../art/gresca-hanga-spec.js');
  const L = createHangaLook(H, RA);
  const tilt = H.camera.slopeFollow.tilt;
  try {
   assert.equal(L.camera.partialPitchDeg(-10, -30), H.cameraPitch(-10, -30, Infinity, 0));
   H.camera.slopeFollow.tilt = 1;
   assert.equal(L.camera.partialPitchDeg(-10, -30), -30);
   assert.equal(L.camera.lookAheadM, H.camera.slopeFollow.lookAheadM);
   assert.equal(L.camera.riderMarginDeg, H.camera.slopeFollow.riderMarginDeg);
  } finally {
   H.camera.slopeFollow.tilt = tilt;
  }
 });

 it('formats canvas colours the way the view did', () => {
  assert.equal(cssRgb(31, 74, 58), 'rgb(31,74,58)');
  assert.equal(cssRgba([246, 248, 255], 0.8 * (1 - 0.3)), 'rgba(246,248,255,0.56)');
  assert.deepEqual(hexRgb('#fff'), [255, 255, 255]);
  assert.throws(() => hexRgb('rgb(1,2,3)'), /not a hex colour/);
 });
});

describe('validateLook rejects a broken look', () => {
 const broken = {
  'no version': { ...look, version: '' },
  'a role that is not a colour': { ...look, roles: ['x'], colour: () => 'banana' },
  'an unknown role in roles': { ...look, roles: ['nope'] },
  'a sky stop out of 0..1': { ...look, sky: { ...look.sky, stops: [[0, '#000'], [2, '#fff']] } },
  'fog rgb with two channels': { ...look, fog: { ...look.fog, rgb: [1, 2] } },
  'a sprite without its colour': { ...look, sprites: { ...look.sprites, rail: {} } },
  'spray alpha above 1': { ...look, sprites: { ...look.sprites, spray: { rgb: [1, 2, 3], maxAlpha: 2 } } },
  'camera without partialPitchDeg': { ...look, camera: { lookAheadM: 30, riderMarginDeg: 6 } },
  'a UI token that is not a custom property': { ...look, ui: { bg: '#000' } },
  'a rider without project': { ...look, rider: { ...look.rider, project: null } },
  'a rig without poses': { ...look, rider: { ...look.rider, poses: { ski: ['ride'], board: [] } } },
 };
 for (const [what, bad] of Object.entries(broken)) {
  it(what, () => assert.throws(() => validateLook(bad), /^Error: Look: /));
 }
});

describe('validateLook rejects a missing or partial park', () => {
 const park = look.park;
 const withPark = (p) => ({ ...look, park: p });
 // Each bad park and the field the error names: a park that is missing is read as empty, so the first field fails.
 const broken = {
  'no park': [undefined, /park\.jumps\.takeoff\.lit/],
  'a jump surface without a tone': [{ ...park, jumps: { ...park.jumps, table: { lit: '#fff', mid: '#888' } } },
   /park\.jumps\.table\.shade/],
  'jumps without a surface': [{ ...park, jumps: { ...park.jumps, sidewall: undefined } }, /park\.jumps\.sidewall\.lit/],
  'no dye': [{ ...park, dye: undefined }, /park\.dye\.lip\.colour/],
  'a dye line without its halo': [{ ...park, dye: { ...park.dye, knuckle: { ...park.dye.knuckle, halo: 'x' } } },
   /park\.dye\.knuckle\.halo/],
  'a dye width of zero for one class': [{
   ...park, dye: { ...park.dye, lip: { ...park.dye.lip, widthByClassM: { ...park.dye.lip.widthByClassM, XL: 0 } } },
  }, /park\.dye\.lip\.widthByClassM\.XL must be > 0/],
  'a dye line without widths': [{ ...park, dye: { ...park.dye, lip: { ...park.dye.lip, widthByClassM: undefined } } },
   /park\.dye\.lip\.widthByClassM\.S/],
  'a rail without a tube': [{ ...park, rail: { ...park.rail, tube: undefined } }, /park\.rail\.tube\.colour/],
  'a tube without tape': [{ ...park, rail: { ...park.rail, tube: { ...park.rail.tube, tape: undefined } } },
   /park\.rail\.tube\.tape\.colour/],
  'a tube of no diameter': [{
   ...park, rail: { ...park.rail, tube: { ...park.rail.tube, diameterM: { standard: 0 } } },
  }, /park\.rail\.tube\.diameterM must be > 0/],
  'a box without legs': [{ ...park, box: { ...park.box, legs: undefined } }, /park rail and box legs and bases/],
  'a rail without a base': [{ ...park, rail: { ...park.rail, base: undefined } }, /park rail and box legs and bases/],
  'a box without a top': [{ ...park, box: { ...park.box, top: undefined } }, /park\.box\.top needs colour and edge/],
  'a box side without its end': [{ ...park, box: { ...park.box, side: { ...park.box.side, end: undefined } } },
   /park\.box\.side needs colour, shade and end/],
  'a piste pole without a height': [{ ...park, pistePole: { topM: 1 } }, /park\.pistePole needs heightM and topM/],
 };
 it('the Hanga look has every park field the cases below take one from', () => {
  assert.equal(validateLook(withPark(park)).park, park);
 });
 for (const [what, [bad, message]] of Object.entries(broken)) {
  it(what, () => assert.throws(() => validateLook(withPark(bad)), message));
 }
});

describe('the game uses the look', () => {
 it('sets the Look\'s UI tokens as CSS custom properties at start-up', async () => {
  const g = await load();
  assert.deepEqual(g.cssProps(), { ...look.ui });
 });
});

describe('the Look picks the loaded map\'s sun (owner decision 6)', () => {
 const ELT = HANGA.maps['el-tarter'];
 const PROC = HANGA.maps.procedural;
 const COURSE_SUN = { azimuthDeg: 76, elevationDeg: 16 }; // El Tarter's baked sun, which the spec's entry overrides
 const lookOf = (map) => createHangaLook(HANGA, RA, map);
 const sunOf = (map) => {
  const l = lookOf(map);
  return [l.sky.sun.azimuthDeg, l.sky.sun.elevationDeg, l.map.sunFrom];
 };
 const DEFAULT_SUN = [PROC.sun.azimuthDeg, PROC.sun.elevationDeg, 'default'];

 it('no map, or the test slope and play mountain (no id), keep the procedural sun and mean slope', () => {
  const want = DEFAULT_SUN;
  assert.deepEqual(sunOf(undefined), want);
  assert.deepEqual(sunOf({ id: null, courseSun: null }), want);
  assert.equal(look.rider.meanSlopeDeg, PROC.meanSlopeDeg);
  assert.deepEqual({ ...look.map }, { id: 'procedural', specId: 'procedural', sunFrom: 'default' });
 });

 it('a map the spec lists uses its entry, not the course file\'s sun', () => {
  assert.equal(ELT.sun.azimuthDeg, 110);
  assert.deepEqual(sunOf({ id: 'el-tarter', courseSun: COURSE_SUN }), [110, ELT.sun.elevationDeg, 'spec']);
  assert.equal(lookOf({ id: 'el-tarter', courseSun: COURSE_SUN }).rider.meanSlopeDeg, ELT.meanSlopeDeg);
 });

 it('a map the spec does not list uses the course file\'s sun, and the procedural one without it', () => {
  assert.deepEqual(sunOf({ id: 'no-such-map', courseSun: COURSE_SUN }), [76, 16, 'course']);
  assert.deepEqual(sunOf({ id: 'no-such-map', courseSun: null }), DEFAULT_SUN);
  assert.equal(lookOf({ id: 'no-such-map', courseSun: COURSE_SUN }).rider.meanSlopeDeg, PROC.meanSlopeDeg);
  assert.equal(sunOf({ id: 'toString', courseSun: null })[2], 'default', 'an id is looked up as an own key only');
 });

 it('each game builds its own look from its own map (nothing is shared between games)', async () => {
  const a = await load();
  assert.deepEqual(a.debug.lookSun(), { azimuthDeg: PROC.sun.azimuthDeg, elevationDeg: PROC.sun.elevationDeg });
  assert.equal(a.debug.mapId, 'procedural');
 });
});
