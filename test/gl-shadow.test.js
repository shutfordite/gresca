// @areas view
// E2: the GPU terrain's soft sun shadows, in Node: the ridge shadows read along the sun through the height rings (the
// shader's JS mirror, G7b), the trees' shadows cast into the rings' tiles, the rider's shadow, the texture budget
// and the painted shadows the GPU path leaves out. (CI cannot run WebGL: the shader is checked in the preview.)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { treeShadowCover, SUN_SHADOW } from '../src/view/gl/sun-shadow.js';
import { riderShadow } from '../src/view/gl/rider-shadow.js';
import { castTileTreeShadows, treeIndex, SURFACE_CHANNELS } from '../src/view/gl/tile-bake.js';
import { sunTerrain, RING_SHADOW, SUN_PASS_FRAGMENT } from '../src/view/gl/tile-textures.js';
import { sunOnGrid, snowLook, SNOW_FRAGMENT } from '../src/view/gl/snow-material.js';
import { terrainTextureBytes } from '../src/view/gl/gl-budget.js';
import { TILE_TEXELS } from '../src/world/height-tiles.js';
import { createHangaLook } from '../src/view/look/hanga.js';
import { createMapFrame } from '../src/world/map-frame.js';
import { paintTrees } from '../src/view/colour-map.js';

const require = createRequire(import.meta.url);
const look = createHangaLook(require('../art/gresca-hanga-spec.js'));
const DEG = Math.PI / 180;

// Flat ground with a rounded ridge (peak height m, 30 m half-width: a cosine, smooth as the terrain's bicubic ridges)
// along the line u = RIDGE_U, for a sun along +u; the sun visibility (0..255) the shader's march gives each metre of
// the line v = 0 (sunTerrain, its JS mirror).
const NX = 240;
const RIDGE_U = 160;
const RIDGE_HALF_WIDTH = 30; // m
const ridgeHeight = (height) => (u) => {
 const t = Math.min(1, Math.abs(u - RIDGE_U) / RIDGE_HALF_WIDTH);
 return height * 0.5 * (1 + Math.cos(Math.PI * t));
};
function ridgeRow(height, sun) {
 const at = ridgeHeight(height);
 const row = new Uint8Array(NX);
 for (let u = 0; u < NX; u++) {
  row[u] = Math.round(sunTerrain((pu) => at(pu), u, 0, at(u), sun, RING_SHADOW.FIRST_TEXELS) * 255);
 }
 return row;
}
const sunAlong = (elevationDeg, sign = 1) => [sign * Math.cos(elevationDeg * DEG), 0, Math.sin(elevationDeg * DEG)];

describe('terrain shadows read along the sun', () => {
 const sun = sunAlong(20); // the sun is at +u: light travels toward -u, so the shadow falls at u < RIDGE_U
 const vis = ridgeRow(20, sun);
 const row = (i) => vis[i];

 it('shades the side of a ridge away from the sun and not the sunny side', () => {
  const shadowLength = 20 / Math.tan(20 * DEG); // about 55 m
  for (let i = RIDGE_U + 1; i < NX - 1; i++) assert.equal(row(i), 255, 'sunny side, u ' + i);
  assert.ok(row(RIDGE_U - 20) < 20, 'deep in the shadow');
  assert.ok(row(Math.round(RIDGE_U - shadowLength * 0.5)) < 20);
  assert.equal(row(RIDGE_U - Math.round(shadowLength * 1.6)), 255, 'far past the shadow it is sunny again');
 });

 it('has a penumbra: visibility only rises with distance behind the ridge (monotonic), through the mid-greys', () => {
  let deepest = RIDGE_U;
  for (let i = RIDGE_U; i >= 3; i--) if (row(i) < row(deepest)) deepest = i;
  let last = -1;
  let grey = 0;
  for (let i = deepest; i >= 3; i--) { // from the darkest point out
   const v = row(i);
   assert.ok(v >= last, 'u ' + i + ': ' + v + ' < ' + last);
   last = v;
   if (v > 20 && v < 235) grey++;
  }
  assert.ok(grey >= 4, 'a soft edge, not a step: ' + grey + ' grey texels');
 });

 it('is lit everywhere on flat ground, and with the sun straight overhead', () => {
  assert.ok(ridgeRow(0, sun).every((v) => v === 255));
  assert.ok(ridgeRow(20, [0, 0, 1]).every((v) => v === 255));
 });

 it('moves the shadow to the other side when the sun does', () => {
  const other = ridgeRow(20, sunAlong(20, -1));
  assert.ok(other[RIDGE_U + 20] < 20);
  assert.equal(other[RIDGE_U - 20], 255);
 });

 it('makes a longer shadow of a taller ridge and of a lower sun', () => {
  const length = (v) => v.reduce((n, x, k) => n + (x < 128 && k < RIDGE_U ? 1 : 0), 0);
  assert.ok(length(ridgeRow(20, sunAlong(12))) > length(vis));
  assert.ok(length(ridgeRow(40, sun)) > length(vis));
 });

 it('blocks more the higher the ridge stands over the sun\'s ray', () => {
  const rays = [10, 14, 18, 24, 36].map((height) => ridgeRow(height, sun)[RIDGE_U - 100]);
  for (let n = 1; n < rays.length; n++) assert.ok(rays[n] <= rays[n - 1]);
  assert.ok(rays[0] > rays[rays.length - 1], 'and does block');
 });

 it('is what the GPU draws into the sun ring once a tile is up, and what the snow reads from it', () => {
  assert.match(SUN_PASS_FRAGMENT, /sunTerrain\(uv, tileHeight\(uv, uLevel\), SHADOW_FIRST \* s\)/);
  assert.match(SNOW_FRAGMENT, /tileSun\(vGrid, uLevel\) \* surface\.g/, 'the ridges\' shadows times the trees\'');
 });
});

// The compass bearing (deg, clockwise from north) of a grid vector (u, v) seen from the world.
function bearingOf(frame, du, dv) {
 const w = frame.vecToWorld(du, dv, { x: 0, y: 0 });
 return (Math.atan2(w.x, w.y) / DEG + 360) % 360;
}

describe('tree shadows', () => {
 const size = TILE_TEXELS;
 const TREE_AT = 92; // m, the lone tree at grid (92, 92): the middle of the level-0 tile from (60, 60)
 const ORIGIN = 60;  // m, the tile's first texel

 // The sun visibility (0..255) of the tile around a lone tree, cast as tile-bake.js does.
 function castLone(sun) {
  const frame = createMapFrame();
  const index = treeIndex([frame.toWorld(TREE_AT, TREE_AT, {})], frame, 256, 256);
  const vis = new Float32Array(size * size).fill(1);
  castTileTreeShadows(vis, index, sun, ORIGIN, ORIGIN, 1);
  return Uint8Array.from(vis, (x) => Math.round(x * 255));
 }

 // The centroid direction (grid u, v) of the sun taken away around a lone tree.
 function shadowDirection(sun) {
  const vis = castLone(sun);
  let su = 0;
  let sv = 0;
  for (let v = 0; v < size; v++) {
   for (let u = 0; u < size; u++) {
    const taken = 255 - vis[v * size + u];
    su += taken * (ORIGIN + u - TREE_AT);
    sv += taken * (ORIGIN + v - TREE_AT);
   }
  }
  return [su, sv];
 }

 for (const rotation of [0, 37 * DEG, 300 * DEG, -1.1]) {
  it('falls away from the sun azimuth through the map frame (rotation ' + Math.round(rotation / DEG) + ' deg)', () => {
   const frame = createMapFrame({ rotation });
   const [du, dv] = shadowDirection(sunOnGrid(look.sky, frame));
   const want = (look.sky.sun.azimuthDeg - frame.rotation / DEG + 180) % 360;
   const got = bearingOf(frame, du, dv);
   const off = Math.abs(((got - want + 540) % 360) - 180);
   assert.ok(off < 3, 'shadow bearing ' + got.toFixed(1) + ' vs ' + want.toFixed(1));
  });
 }

 it('is soft, tapered, at most as long as allowed, and never sunnier than before', () => {
  const sun = sunOnGrid(look.sky, createMapFrame());
  const vis = castLone(sun);
  assert.ok(vis.every((v) => v >= 255 * (1 - SUN_SHADOW.TREE_STRENGTH) - 1));
  const mids = vis.filter((v) => v > 130 && v < 250).length;
  assert.ok(mids > 20, 'soft edges');
  const flat = Math.hypot(sun[0], sun[1]);
  const length = Math.min(SUN_SHADOW.TREE_MAX_LENGTH_M, SUN_SHADOW.TREE_HEIGHT_M * flat / sun[2]);
  assert.equal(treeShadowCover(length * 1.5 + 5, 0, length), 0);
  assert.ok(treeShadowCover(0, 0, length) > 0.99);
  assert.ok(treeShadowCover(length * 0.5, 0, length) < treeShadowCover(0, 0, length));
  assert.ok(treeShadowCover(2, 0.8, length) > treeShadowCover(2, 1.8, length));
 });
});

describe('rider shadow', () => {
 const sun = sunAlong(22);
 const out = { du: 0, dv: 0, axisU: 0, axisV: 0, along: 0, across: 0, strength: 0, soft: 0 };
 const at = (air) => ({ ...riderShadow(air, sun, out) });

 it('lies under the rider on the ground and slides away from the sun in the air', () => {
  const ground = at(0);
  assert.equal(Math.abs(ground.du), 0);
  assert.equal(Math.abs(ground.dv), 0);
  const air = at(3);
  assert.ok(air.du < 0, 'away from the sun (+u)');
  assert.ok(Math.abs(air.du - -3 / Math.tan(22 * DEG)) < 1e-9);
  assert.ok(ground.axisU < 0 && Math.abs(Math.hypot(ground.axisU, ground.axisV) - 1) < 1e-12);
 });

 it('grows softer, lighter and bigger with air height', () => {
  const heights = [0, 0.5, 1, 2, 4, 8];
  for (let n = 1; n < heights.length; n++) {
   const a = at(heights[n - 1]);
   const b = at(heights[n]);
   assert.ok(b.soft >= a.soft && b.strength < a.strength && b.along > a.along && b.across > a.across);
  }
  assert.ok(at(100).soft <= 1);
 });

 it('writes into the object it is given and returns it', () => {
  assert.equal(riderShadow(1, sun, out), out);
  assert.equal(Math.abs(riderShadow(-2, sun, out).du), 0, 'below the ground counts as on it');
 });
});

describe('the snow shader', () => {
 it('uses no GLSL ES 3.0 reserved word as a name (a compile error the Node tests cannot see)', () => {
  const reserved = ['cast', 'common', 'partition', 'active', 'filter', 'input', 'output', 'sample', 'superp',
   'namespace', 'using', 'template', 'this', 'resource', 'subroutine', 'inline', 'noinline', 'public', 'external',
   'interface',
   'long', 'short', 'half', 'fixed', 'unsigned', 'hvec2', 'fvec2', 'sizeof', 'goto', 'enum', 'typedef', 'union',
   'asm', 'class', 'volatile', 'static', 'extern'];
  for (const word of reserved) {
   assert.ok(!new RegExp('\\b(float|vec[234]|int|bool)\\s+' + word + '\\b').test(SNOW_FRAGMENT), word);
  }
  assert.match(SNOW_FRAGMENT, /uRiderShadow/);
 });
});

describe('shadow texture memory and the GPU path', () => {
 it('costs no texture for the ridges (read along the sun) and one byte of the surface for the trees', () => {
  assert.deepEqual(SURFACE_CHANNELS, ['groomed', 'treeVisibility', 'powder', 'spare']);
  const before = 38 * 1048576; // E1: about 38 MiB for the procedural map, with its slope and aux textures
  const bytes = terrainTextureBytes(256, 1000, 2450);
  assert.ok(bytes.gpuBytes < before / 3, 'gpu ' + bytes.gpuBytes);
  assert.doesNotMatch(SNOW_FRAGMENT, /uAux|uSlope/, 'no aux or slope texture');
 });

 it('takes the shadow colour from the Look', () => {
  const t = snowLook(look, createMapFrame()).shadowTint;
  const hex = look.colour('powderShade');
  assert.deepEqual(t.map((x) => Math.round(x * 255)), [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16)));
 });

 it('paints the tree shadows into the colour map for the CPU raycaster only', () => {
  const frame = createMapFrame();
  const fills = [];
  const ctx = {
   fillStyle: '', beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {},
   fill() { fills.push(this.fillStyle); },
  };
  const trees = [{ x: 10, y: -10 }, { x: 20, y: -30 }];
  paintTrees(ctx, trees, frame, look.colour, true);
  assert.deepEqual(fills, ['mapTreeShadow', 'treeCrown', 'mapTreeShadow', 'treeCrown'].map(look.colour));
  fills.length = 0;
  paintTrees(ctx, trees, frame, look.colour, false);
  assert.deepEqual(fills, ['treeCrown', 'treeCrown'].map(look.colour), 'the GPU bakes its own soft shadows');
 });
});
