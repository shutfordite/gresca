// The GPU terrain's ring textures (ADR 0015, G7b) and the GLSL that reads them: heights (R32F, five levels), the
// surface (RGBA8, levels 0 to 3: groomed, the trees' shadows, the loose snow), the piste's across coordinate (R16F,
// level 0) and the terrain's cast shadows (R8, levels 0 to 3, drawn on the GPU by reading along the sun through the
// height rings once a tile is up), each a ring of 4 x 4 tiles addressed toroidally. Textures hold no CPU copy: tiles
// go up with texSubImage3D through three.js's copyTextureToTexture, and a lost context re-bakes them.
import { TILE_LEVELS, TILE_TEXELS } from '../../world/height-tiles.js';
import { SURFACE_LEVELS, TILE_SURFACE } from './tile-bake.js';
import { RING_SAFE_TEXELS } from './tile-rings.js';

/** Tunables of the terrain's cast shadows, read along the sun through the height rings (sunTerrain). */
export const RING_SHADOW = Object.freeze({
 STEPS: 12,          // height samples toward the sun from each vertex, spaced further apart the further out
 REFINE: 3,          // samples more on each side of the steepest one (a ridge's crest lies between two samples)
 FIRST_TEXELS: 2,    // the first sample is this many of the vertex's level's texels away (m at level 0)
 REACH_M: 800,       // m, the last sample: a ridge further than this casts no shadow
 PENUMBRA_SLOPE: 0.12, // m/m, the angular width of the soft edge (as sun-shadow.js): +-3.4 deg
});

/** GLSL: the rings' uniforms and readers, for any stage: tileLevel, tileHeight, ringHeight, tileSurface, tileSun. */
export const TILE_GLSL = `
precision highp int;
precision highp sampler2DArray;
uniform highp sampler2DArray uTileH; // m, R32F: heights at level L's spacing (2^L m), layer L
uniform sampler2DArray uTileS;       // RGBA8: groomed, trees' sun, loose snow (levels 0..${SURFACE_LEVELS - 1})
uniform sampler2DArray uTileSun;     // R8: the sun the terrain lets through (sunTerrain, drawn once a tile)
uniform vec2 uCamGrid;               // m, the camera on the grid
uniform vec2 uMapSize;               // m, the map's grid extent
uniform vec2 uTexelMax[${TILE_LEVELS}];   // the last texel of each level on the map
uniform vec3 uSun;                   // unit vector toward the sun: grid u, v, up
uniform float uRingSide;             // texels of a ring texture's side (4 tiles, fewer on a small map)
const float RING_SAFE = ${RING_SAFE_TEXELS.toFixed(1)};
const int SHADOW_STEPS = ${RING_SHADOW.STEPS};
const int SHADOW_REFINE = ${RING_SHADOW.REFINE};
const float SHADOW_FIRST = ${RING_SHADOW.FIRST_TEXELS.toFixed(1)};
const float SHADOW_REACH_M = ${RING_SHADOW.REACH_M.toFixed(1)};
const float SHADOW_PENUMBRA = ${RING_SHADOW.PENUMBRA_SLOPE};
const float POWDER_M_PER_BYTE = ${TILE_SURFACE.POWDER_M_PER_BYTE};
// The finest level whose ring holds grid point uv: within RING_SAFE of its texels from the camera on both axes.
int tileLevel(vec2 uv) {
 vec2 d = abs(uv - uCamGrid);
 float texels = max(d.x, d.y) / RING_SAFE;
 return int(clamp(ceil(log2(max(texels, 1.0))), 0.0, ${TILE_LEVELS - 1}.0));
}
// m, the height of level L's texel nearest uv (clamped to the map)
float tileHeight(vec2 uv, int level) {
 float s = exp2(float(level));
 ivec2 t = ivec2(floor(clamp(uv, vec2(0.0), uMapSize) / s + 0.5));
 t = min(t, ivec2(uTexelMax[level]));
 return texelFetch(uTileH, ivec3(t % int(uRingSide), level), 0).r;
}
// m, the height at uv from the finest ring that holds it
float ringHeight(vec2 uv) {
 vec2 p = clamp(uv, vec2(0.0), uMapSize);
 return tileHeight(p, tileLevel(p));
}
// The surface at uv from level L's ring, filtered (the texture repeats: the ring's toroidal wrap is seamless).
vec4 tileSurface(vec2 uv, int level) {
 float s = exp2(float(level));
 vec2 t = min(clamp(uv, vec2(0.0), uMapSize) / s, uTexelMax[level]);
 return texture(uTileS, vec3((t + 0.5) / uRingSide, float(min(level, ${SURFACE_LEVELS - 1}))));
}
// 0..1, the sun the terrain lets through at uv from level L's ring (sunTerrain, drawn when the tile went up)
float tileSun(vec2 uv, int level) {
 if (level >= ${SURFACE_LEVELS}) return 1.0;
 float s = exp2(float(level));
 vec2 t = min(clamp(uv, vec2(0.0), uMapSize) / s, uTexelMax[level]);
 return texture(uTileSun, vec3((t + 0.5) / uRingSide, float(level))).r;
}
// 0..1, the sun the terrain lets through to the point uv at height h (m): the steepest rise toward the sun, read at
// SHADOW_STEPS points out to SHADOW_REACH_M and SHADOW_REFINE more either side of the steepest, against the sun's
// soft disc (SHADOW_PENUMBRA wide). firstM: the first point's distance (m), a couple of the point's own texels.
float sunTerrain(vec2 uv, float h, float firstM) {
 float flatSun = length(uSun.xy);
 if (flatSun < 1e-4) return 1.0;
 vec2 dir = uSun.xy / flatSun;
 float tanSun = uSun.z / flatSun;
 float grow = pow(SHADOW_REACH_M / firstM, 1.0 / float(SHADOW_STEPS - 1));
 float dist = firstM;
 float best = -1e9;
 float bestDist = firstM;
 for (int k = 0; k < SHADOW_STEPS; k++) {
  float rise = (ringHeight(uv + dir * dist) - h) / dist;
  if (rise > best) {
   best = rise;
   bestDist = dist;
  }
  dist *= grow;
 }
 for (int r = 1; r <= SHADOW_REFINE; r++) {
  float f = pow(grow, float(r) / float(SHADOW_REFINE + 1));
  best = max(best, (ringHeight(uv + dir * bestDist * f) - h) / (bestDist * f));
  best = max(best, (ringHeight(uv + dir * bestDist / f) - h) / (bestDist / f));
 }
 return 1.0 - clamp((best - tanSun) / SHADOW_PENUMBRA + 0.5, 0.0, 1.0);
}
`;

/** GLSL: the piste's across coordinate (m) at uv from level 0's ring (uTileA, R16F; 0 off the piste). */
export const ACROSS_GLSL = `
uniform sampler2D uTileA;
float tileAcross(vec2 uv) {
 vec2 t = min(clamp(uv, vec2(0.0), uMapSize), uTexelMax[0]);
 return texture(uTileA, (t + 0.5) / uRingSide).r;
}
`;

/** The level (0..TILE_LEVELS - 1) whose ring holds grid point (u, v) m for a camera at (camU, camV): tileLevel. */
export function tileLevel(u, v, camU, camV) {
 const texels = Math.max(Math.abs(u - camU), Math.abs(v - camV)) / RING_SAFE_TEXELS;
 return Math.min(TILE_LEVELS - 1, Math.max(0, Math.ceil(Math.log2(Math.max(texels, 1)))));
}

/**
 * 0..1, the sun reaching grid point (u, v) at height h (m): the JS mirror of sunTerrain. heightAt(u, v) -> m (the
 * rings' heights); sun: unit vector toward the sun on the grid [u, v, up]; firstM: the first sample's distance (m).
 */
export function sunTerrain(heightAt, u, v, h, sun, firstM) {
 const S = RING_SHADOW;
 const flat = Math.hypot(sun[0], sun[1]);
 if (flat < 1e-4) return 1;
 const du = sun[0] / flat;
 const dv = sun[1] / flat;
 const tan = sun[2] / flat;
 const grow = (S.REACH_M / firstM) ** (1 / (S.STEPS - 1));
 const riseAt = (dist) => (heightAt(u + du * dist, v + dv * dist) - h) / dist;
 let dist = firstM;
 let best = -1e9;
 let bestDist = firstM;
 for (let k = 0; k < S.STEPS; k++) {
  const rise = riseAt(dist);
  if (rise > best) {
   best = rise;
   bestDist = dist;
  }
  dist *= grow;
 }
 for (let r = 1; r <= S.REFINE; r++) {
  const f = grow ** (r / (S.REFINE + 1));
  best = Math.max(best, riseAt(bestDist * f), riseAt(bestDist / f));
 }
 return 1 - Math.max(0, Math.min(1, (best - tan) / S.PENUMBRA_SLOPE + 0.5));
}

// A DataArrayTexture of side x side x depth with no CPU data (three.js allocates it on the GPU at first use).
function ringTexture(THREE, side, depth, format, type, internalFormat, linear) {
 const t = new THREE.DataArrayTexture(null, side, side, depth);
 t.format = format;
 t.type = type;
 t.internalFormat = internalFormat;
 t.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
 t.magFilter = t.minFilter;
 t.wrapS = THREE.RepeatWrapping; // the ring is toroidal: a filtered read across its seam reads the next tile
 t.wrapT = THREE.RepeatWrapping;
 t.generateMipmaps = false;
 t.flipY = false;
 t.unpackAlignment = 1;
 t.colorSpace = THREE.NoColorSpace;
 t.source.dataReady = false; // allocate only (texStorage3D): the tiles fill it
 t.needsUpdate = true;
 return t;
}

// A scratch DataTexture of one tile: three.js's copyTextureToTexture uploads its data with texSubImage3D / 2D.
function tileSource(THREE, data, format, type) {
 const t = new THREE.DataTexture(data, TILE_TEXELS, TILE_TEXELS, format, type);
 t.unpackAlignment = 1;
 return t;
}

/** The shadow pass's vertex shader: a quad over the whole target; the viewport and scissor keep it to one slot. */
const SUN_PASS_VERTEX = `
precision highp float;
in vec3 position;
void main() {
 gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** The shadow pass's fragment shader: sunTerrain at the texel of the tile in the slot it draws. */
export const SUN_PASS_FRAGMENT = `
precision highp float;
${TILE_GLSL}
uniform vec4 uSlot;   // texels: the slot's first texel in the ring texture; the tile's first texel on the level
uniform int uLevel;   // the tile's level
out vec4 outColour;
void main() {
 vec2 texel = floor(gl_FragCoord.xy) - uSlot.xy + uSlot.zw; // the tile's texel on its level's lattice
 float s = exp2(float(uLevel));
 vec2 uv = texel * s;
 outColour = vec4(sunTerrain(uv, tileHeight(uv, uLevel), SHADOW_FIRST * s), 0.0, 0.0, 1.0);
}
`;

const MAX_PENDING = 128; // tiles whose shadows wait for the frame's uploads to finish (a whole boot is 80)

// The pass that draws a tile's cast shadows into the sun ring: one quad into one slot of one layer.
function createSunPass(THREE, renderer, side, uniforms) {
 const target = new THREE.WebGLArrayRenderTarget(side, side, SURFACE_LEVELS, {
  format: THREE.RedFormat,
  type: THREE.UnsignedByteType,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  wrapS: THREE.RepeatWrapping,
  wrapT: THREE.RepeatWrapping,
  generateMipmaps: false,
  depthBuffer: false,
 });
 target.texture.colorSpace = THREE.NoColorSpace;
 target.scissorTest = true;
 const geo = new THREE.BufferGeometry();
 geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
 const material = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: SUN_PASS_VERTEX,
  fragmentShader: SUN_PASS_FRAGMENT,
  uniforms: {
   ...uniforms,
   uTileSun: { value: null }, // never the target it draws into (a feedback loop), though the pass reads it not
   uSlot: { value: new THREE.Vector4() },
   uLevel: { value: 0 },
  },
  depthTest: false,
  depthWrite: false,
 });
 const mesh = new THREE.Mesh(geo, material);
 mesh.frustumCulled = false;
 const scene = new THREE.Scene();
 scene.add(mesh);
 const camera = new THREE.Camera();
 const pending = new Int32Array(MAX_PENDING * 5); // level, ti, tj, slotI, slotJ
 let count = 0;
 function queue(level, ti, tj, slotI, slotJ) {
  if (level >= SURFACE_LEVELS || count >= MAX_PENDING) return;
  const o = count * 5;
  pending[o] = level;
  pending[o + 1] = ti;
  pending[o + 2] = tj;
  pending[o + 3] = slotI;
  pending[o + 4] = slotJ;
  count++;
 }
 // Draws every queued tile's shadows: after the frame's uploads, so the march reads every ring the shader may.
 function flush() {
  if (count === 0) return;
  const before = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  for (let n = 0; n < count; n++) {
   const o = n * 5;
   const level = pending[o];
   target.viewport.set(pending[o + 3], pending[o + 4], TILE_TEXELS, TILE_TEXELS);
   target.scissor.copy(target.viewport);
   material.uniforms.uSlot.value.set(pending[o + 3], pending[o + 4], pending[o + 1] * TILE_TEXELS,
    pending[o + 2] * TILE_TEXELS);
   material.uniforms.uLevel.value = level;
   renderer.setRenderTarget(target, level);
   renderer.render(scene, camera);
  }
  renderer.setRenderTarget(before);
  renderer.autoClear = autoClear;
  count = 0;
 }
 return { texture: target.texture, queue, flush };
}

/**
 * The ring textures for rings (tile-rings.js) and their uploader: {heights, surface, across, sun (three.js textures),
 * texelMax (Vector2 per level, for uTexelMax), upload(level, ti, tj, slotI, slotJ, out) (tile-rings.js's upload),
 * bindSunPass(uniforms) (the shared uniforms the shadow pass reads: TILE_GLSL's, set each frame), flushSun() (draws
 * the shadows of the tiles uploaded since the last call; after the frame's update, before the frame's draw)}.
 * renderer: the THREE.WebGLRenderer. out: the baker's (tile-bake.js), whose scratch arrays the sources wrap.
 */
export function createRingTextures(THREE, renderer, rings, out) {
 const side = rings.side;
 const heights = ringTexture(THREE, side, TILE_LEVELS, THREE.RedFormat, THREE.FloatType, 'R32F', false);
 const surface = ringTexture(THREE, side, SURFACE_LEVELS, THREE.RGBAFormat, THREE.UnsignedByteType, 'RGBA8', true);
 const across = new THREE.DataTexture(null, side, side, THREE.RedFormat, THREE.HalfFloatType);
 across.internalFormat = 'R16F';
 across.minFilter = THREE.LinearFilter;
 across.magFilter = THREE.LinearFilter;
 across.wrapS = THREE.RepeatWrapping;
 across.wrapT = THREE.RepeatWrapping;
 across.generateMipmaps = false;
 across.colorSpace = THREE.NoColorSpace;
 across.source.dataReady = false;
 across.needsUpdate = true;
 const sources = {
  heights: tileSource(THREE, out.heights, THREE.RedFormat, THREE.FloatType),
  surface: null,
  across: null,
 };
 const at = new THREE.Vector3();
 const at2 = new THREE.Vector2();
 const texelMax = [];
 for (let level = 0; level < TILE_LEVELS; level++) {
  const m = rings.texelMax(level);
  texelMax.push(new THREE.Vector2(m.u, m.v));
 }
 function upload(level, ti, tj, slotI, slotJ, tile) {
  at.set(slotI, slotJ, level);
  renderer.copyTextureToTexture(sources.heights, heights, null, at);
  if (tile.surface !== null) {
   sources.surface ??= tileSource(THREE, tile.surface, THREE.RGBAFormat, THREE.UnsignedByteType);
   renderer.copyTextureToTexture(sources.surface, surface, null, at);
  }
  if (tile.across !== null) {
   sources.across ??= tileSource(THREE, tile.across, THREE.RedFormat, THREE.HalfFloatType);
   at2.set(slotI, slotJ);
   renderer.copyTextureToTexture(sources.across, across, null, at2);
  }
  if (pass !== null) pass.queue(level, ti, tj, slotI, slotJ);
 }
 let pass = null; // set once by bindSunPass
 function bindSunPass(uniforms) {
  pass = createSunPass(THREE, renderer, side, uniforms);
  return pass.texture;
 }
 const flushSun = () => pass.flush();
 return { heights, surface, across, texelMax, upload, bindSunPass, flushSun };
}
