// @areas view
// The GPU terrain's rings (G7b, ADR 0015): what a tile holds (the terrain's heights, groomed, loose snow, the piste's
// across coordinate and the trees' shadows at its level), which tiles each ring keeps around the camera, that the
// tiles the shader may read are always there while the camera moves, and that the rest is spread over frames.
// Node has no WebGL: the upload is a function the rings call; the shaders' level choice has a JS mirror.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/world/terrain.js';
import { createMapFrame } from '../src/world/map-frame.js';
import { polylineCourseFromWorld } from '../src/world/polyline-course.js';
import { createHeightTiles, TILE_TEXELS, TILE_LEVELS, RING_TILES, levelSpacingM, tileSizeM }
 from '../src/world/height-tiles.js';
import { createTileBaker, tilePhases, nearCourseMask, SURFACE_LEVELS, SURFACE_CHANNELS, TILE_SURFACE }
 from '../src/view/gl/tile-bake.js';
import { createTileRings, RING_SAFE_TEXELS, BAKE_PHASES_PER_FRAME } from '../src/view/gl/tile-rings.js';
import { tileLevel, TILE_GLSL } from '../src/view/gl/tile-textures.js';
import { CLIPMAP, levelSpacing } from '../src/view/gl/terrain-mesh.js';
import { SNOW_VERTEX, SNOW_FRAGMENT } from '../src/view/gl/snow-material.js';
import { MAP_ROTATION_DEG } from './harness.js';

const ROTATION = MAP_ROTATION_DEG * Math.PI / 180;
const SUN = [0.6, -0.55, 0.58]; // a unit-ish vector toward the sun on the grid, about 35 deg up
const PISTE_W = 40; // m

// A 1.5 x 3 km slope on a 10 m grid (turned with the rotated runs), a straight piste down its middle groomed by the
// course as map-loader.js grooms a real map, and a little forest beside it.
function world() {
 const cellM = 10;
 const nx = 151;
 const ny = 301;
 const data = new Float32Array(nx * ny);
 for (let j = 0; j < ny; j++) {
  for (let i = 0; i < nx; i++) data[j * nx + i] = 2500 - 0.3 * j * cellM + 20 * Math.sin(i / 7) * Math.cos(j / 11);
 }
 const frame = createMapFrame({ originX: -750, originY: 1500, rotation: ROTATION });
 const xy = new Float64Array(8);
 const p = { x: 0, y: 0 };
 [[750, 100], [700, 1000], [780, 2000], [750, 2900]].forEach(([u, v], k) => {
  frame.toWorld(u, v, p);
  xy[k * 2] = p.x;
  xy[k * 2 + 1] = p.y;
 });
 const course = polylineCourseFromWorld(xy, { width: PISTE_W });
 const where = { s: 0, d: 0, tx: 0, ty: 0 };
 const groomed = (x, y) => {
  course.project(x, y, where);
  const t = Math.max(0, Math.min(1, (Math.abs(where.d) - PISTE_W / 2) / 6));
  return 1 - t * t * (3 - 2 * t);
 };
 const terrain = Terrain.create({ base: Terrain.grid(data, nx, ny, cellM, frame), groomed });
 const treeArr = [];
 for (let k = 0; k < 40; k++) { // in one 64 m tile
  treeArr.push(frame.toWorld(790 + (k % 8) * 5, 1160 + Math.floor(k / 8) * 7, {}));
 }
 return { frame, course, terrain, treeArr, sun: SUN };
}

const W = world();
const baker = createTileBaker(W);
const tiles = createHeightTiles(W);

// Bakes tile (level, ti, tj) whole; returns copies of what it holds.
function bakeTile(level, ti, tj) {
 let out = null;
 for (let k = 0; k < tilePhases(level); k++) out = baker.phase(level, ti, tj, k);
 return {
  heights: out.heights.slice(),
  surface: out.surface && out.surface.slice(),
  across: out.across && out.across.slice(),
 };
}

// The world point of texel (a, b) of tile (level, ti, tj).
function texelWorld(level, ti, tj, a, b) {
 const s = levelSpacingM(level);
 return W.frame.toWorld((ti * TILE_TEXELS + a) * s, (tj * TILE_TEXELS + b) * s, {});
}

const halfToFloat = (h) => {
 const e = (h >> 10) & 0x1f;
 const m = h & 0x3ff;
 const v = e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15);
 return h & 0x8000 ? -v : v;
};

describe('a tile of the rings', () => {
 const g = W.frame.toGrid(...Object.values(W.course.point(1200, 0, {})), {});
 const ti = Math.floor(g.u / tileSizeM(0));
 const tj = Math.floor(g.v / tileSizeM(0));
 const tile = bakeTile(0, ti, tj);

 it('holds the terrain\'s heights, as world/height-tiles.js tileHeights, a few rows a phase', () => {
  const want = tiles.tileHeights(0, ti, tj, new Float32Array(TILE_TEXELS * TILE_TEXELS));
  assert.deepEqual(tile.heights, want);
  assert.equal(tilePhases(0), tilePhases(SURFACE_LEVELS - 1));
  assert.ok(tilePhases(SURFACE_LEVELS) < tilePhases(0), 'level 4 has heights only (it only casts shadows)');
  assert.equal(bakeTile(SURFACE_LEVELS, 0, 0).surface, null);
 });

 it('holds groomed, the loose snow before grooming and the across coordinate, linear between samples', () => {
  assert.deepEqual(SURFACE_CHANNELS, ['groomed', 'treeVisibility', 'powder', 'spare']);
  const stride = TILE_SURFACE.PISTE_LATTICE_M; // texels at level 0
  let onPiste = 0;
  for (let b = 0; b < TILE_TEXELS; b += stride) {
   for (let a = 0; a < TILE_TEXELS; a += stride) {
    const p = texelWorld(0, ti, tj, a, b);
    const k = b * TILE_TEXELS + a;
    const groomed = W.terrain.groomed(p.x, p.y);
    // bytes round by half a step: groomed 1/510, powder 2 mm
    assert.ok(Math.abs(tile.surface[k * 4] / 255 - groomed) <= 1 / 510 + 1e-9, 'groomed at ' + a + ', ' + b);
    const powder = tile.surface[k * 4 + 2] * TILE_SURFACE.POWDER_M_PER_BYTE * (1 - tile.surface[k * 4] / 255);
    assert.ok(Math.abs(powder - W.terrain.powder(p.x, p.y)) < 0.006, 'the shader\'s depth is the terrain\'s powder');
    const d = W.course.project(p.x, p.y, {}).d;
    assert.ok(Math.abs(halfToFloat(tile.across[k]) - d) <= Math.abs(d) / 1024 + 1e-3, 'across at ' + a + ', ' + b);
    if (groomed === 1) onPiste++;
   }
  }
  assert.ok(onPiste > 20, 'the tile is on the piste: ' + onPiste);
  assert.equal(bakeTile(1, 0, 0).across, null, 'the across coordinate is level 0\'s only (the ribs fade by 45 m)');
 });

 it('asks the course nothing far from it: the near mask holds every groomed point', () => {
  const S = TILE_SURFACE;
  const mask = nearCourseMask(W.course, W.frame, W.terrain.bounds.width, W.terrain.bounds.length);
  const p = { x: 0, y: 0 };
  let far = 0;
  for (let v = 0; v < W.terrain.bounds.length; v += S.NEAR_CELL_M / 2) {
   for (let u = 0; u < W.terrain.bounds.width; u += S.NEAR_CELL_M / 2) {
    W.frame.toWorld(u, v, p);
    if (!mask.near(u, v)) {
     far++;
     assert.equal(W.terrain.groomed(p.x, p.y), 0, 'groomed outside the mask at ' + u + ', ' + v);
    }
   }
  }
  assert.ok(far > 0.8 * (W.terrain.bounds.width * W.terrain.bounds.length) / (S.NEAR_CELL_M / 2) ** 2,
   'most of the map is far from the run');
 });
});

describe('the trees\' shadows in a tile', () => {
 const forest = W.frame.toGrid(W.treeArr[20].x, W.treeArr[20].y, {});
 const shadowed = (level) => {
  const s = levelSpacingM(level);
  const ti = Math.floor(forest.u / tileSizeM(level));
  const tj = Math.floor(forest.v / tileSizeM(level));
  const t = bakeTile(level, ti, tj);
  let taken = 0; // m² of full shadow
  for (let k = 0; k < TILE_TEXELS * TILE_TEXELS; k++) taken += (1 - t.surface[k * 4 + 1] / 255) * s * s;
  return { taken, t };
 };

 it('shades the forest\'s snow and leaves the rest lit', () => {
  const { taken, t } = shadowed(0);
  assert.ok(taken > 40 * 5, 'forty trees take sun from the snow: ' + taken.toFixed(0) + ' m²');
  const lit = t.surface.filter((_, k) => k % 4 === 1 && _ === 255).length;
  assert.ok(lit > TILE_TEXELS * TILE_TEXELS / 2, 'most of the tile is lit');
 });

 it('keeps a forest\'s darkness on coarser levels (wider, fainter shadows) instead of losing it', () => {
  const fine = shadowed(0).taken;
  for (let level = 1; level < SURFACE_LEVELS; level++) {
   const coarse = shadowed(level).taken;
   assert.ok(coarse > 0.5 * fine && coarse < 2 * fine, 'level ' + level + ': ' + coarse.toFixed(0) + ' vs ' +
    fine.toFixed(0) + ' m²');
  }
 });
});

describe('the rings around the camera', () => {
 // Every upload, as [level, ti, tj, slotI, slotJ].
 function recorder() {
  const calls = [];
  return { calls, upload: (level, ti, tj, si, sj) => calls.push([level, ti, tj, si, sj]) };
 }

 // True if every texel the shader may read for a camera at grid (u, v) is in a resident tile (tile-textures.js
 // tileLevel picks the level; the reads stay within RING_SAFE_TEXELS of the camera at that level).
 function readable(rings, u, v) {
  for (let level = 0; level < TILE_LEVELS; level++) {
   const reach = RING_SAFE_TEXELS * levelSpacingM(level);
   const size = tileSizeM(level);
   const across = tiles.tilesAcross(level);
   for (const du of [-reach, 0, reach]) {
    for (const dv of [-reach, 0, reach]) {
     const pu = Math.max(0, Math.min(W.terrain.bounds.width - 1, u + du));
     const pv = Math.max(0, Math.min(W.terrain.bounds.length - 1, v + dv));
     if (tileLevel(pu, pv, u, v) > level) continue;
     const ti = Math.min(across.nu - 1, Math.floor(pu / size));
     const tj = Math.min(across.nv - 1, Math.floor(pv / size));
     if (!rings.resident(level, ti, tj)) return false;
    }
   }
  }
  return true;
 }

 it('bakes at once what the shader reads, into slots by tile index mod 4', () => {
  const rings = createTileRings(W);
  const rec = recorder();
  const p = W.course.point(400, 0, {});
  const g = W.frame.toGrid(p.x, p.y, {});
  rings.update(p.x, p.y, rec.upload);
  assert.ok(readable(rings, g.u, g.v));
  for (const [, ti, tj, si, sj] of rec.calls) {
   assert.equal(si, (ti % RING_TILES) * TILE_TEXELS);
   assert.equal(sj, (tj % RING_TILES) * TILE_TEXELS);
  }
  assert.equal(rings.stats.now, rec.calls.length);
  assert.equal(rings.side, RING_TILES * TILE_TEXELS);
 });

 it('keeps what the shader reads resident down the whole run, spreading the rest at a few phases a frame', () => {
  const rings = createTileRings(W);
  const rec = recorder();
  const p = { x: 0, y: 0 };
  const g = { u: 0, v: 0 };
  W.course.point(0, 0, p);
  rings.update(p.x, p.y, rec.upload);
  const atStart = rings.stats.now;
  const STEP_M = 0.5; // m a frame: 30 m/s at 60 fps
  for (let s = 0; s <= W.course.length; s += STEP_M) {
   W.course.point(s, 0, p);
   rings.update(p.x, p.y, rec.upload);
   W.frame.toGrid(p.x, p.y, g);
   if (!readable(rings, g.u, g.v)) assert.fail('a tile the shader reads is missing at s ' + s);
  }
  assert.ok(rings.stats.spread > 4 * rings.stats.now, 'most tiles are baked over frames: ' +
   JSON.stringify(rings.stats));
  assert.ok(rings.stats.now - atStart <= 2, 'a ride needs (almost) none at once: ' + (rings.stats.now - atStart));
  const frames = W.course.length / STEP_M;
  const phases = rec.calls.length * tilePhases(0);
  assert.ok(phases <= frames * BAKE_PHASES_PER_FRAME + atStart * tilePhases(0));
 });

 it('bakes everything again after invalidate() (a lost context: the textures keep no copy)', () => {
  const rings = createTileRings(W);
  const rec = recorder();
  const p = W.course.point(1500, 0, {});
  rings.update(p.x, p.y, rec.upload);
  const first = rec.calls.length;
  rings.update(p.x, p.y, rec.upload);
  assert.ok(rec.calls.length - first <= 1, 'a still camera bakes at most the one tile in progress');
  rings.invalidate();
  rings.update(p.x, p.y, rec.upload);
  assert.ok(rec.calls.length - first >= first - 1, 're-baked what the shader reads');
 });
});

describe('the shader\'s level for a point', () => {
 it('is the finest level whose ring holds it, and the clipmap level\'s own over its whole mesh', () => {
  assert.equal(tileLevel(10, 10, 0, 0), 0);
  assert.equal(tileLevel(RING_SAFE_TEXELS, 0, 0, 0), 0);
  assert.equal(tileLevel(RING_SAFE_TEXELS + 1, 0, 0, 0), 1);
  assert.equal(tileLevel(1e6, 0, 0, 0), TILE_LEVELS - 1);
  for (let level = 0; level < CLIPMAP.levels; level++) {
   const edge = CLIPMAP.cells / 2 * levelSpacing(level) + CLIPMAP.snapM; // m, the farthest vertex of the level
   assert.ok(edge + 8 * levelSpacing(level) <= RING_SAFE_TEXELS * levelSpacingM(level),
    'level ' + level + ' reads its slopes and relief within its ring');
  }
  assert.match(TILE_GLSL, new RegExp('RING_SAFE = ' + RING_SAFE_TEXELS));
 });
});

describe('the snow\'s slopes and relief', () => {
 it('come from the height rings in the vertex shader, not from baked textures', () => {
  const centralDifferences = 'vSlope = vec2(heightAt(uv + du) - heightAt(uv - du), ' +
   'heightAt(uv + dv) - heightAt(uv - dv))';
  assert.ok(SNOW_VERTEX.includes(centralDifferences));
  assert.match(SNOW_VERTEX, /vRelief = reliefAt\(uv, h\)/);
  assert.match(SNOW_FRAGMENT, /vec2 g = vSlope;/);
  assert.doesNotMatch(SNOW_VERTEX + SNOW_FRAGMENT, /uSlope|uAux|uPiste|uHeight\b/);
 });
});
