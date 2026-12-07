// The GPU terrain (three.js, WebGL2; docs/adr/0008-three-js-gpu-renderer.md): textures baked from the built world,
// the clipmap meshes and the sky on their own canvas under the screen canvas, drawn each frame from the game camera.
import { NEAR_M, FAR_M, createProjection, setProjection } from './gl-projection.js';
import { CLIPMAP, levelGrid, levelOrigin, levelSpacing } from './terrain-mesh.js';
import { bakePaint } from './terrain-bake.js';
import { createTileRings } from './tile-rings.js';
import { createRingTextures } from './tile-textures.js';
import { riderShadow } from './rider-shadow.js';
import { makeDetailTexture, DETAIL_SIZE } from './detail-texture.js';
import { SNOW_VERTEX, SNOW_FRAGMENT, snowLook, sunOnGrid } from './snow-material.js';
import { createTrackRibbon, ribbonLook } from './track-ribbon.js';
import { SKY_VERTEX, SKY_FRAGMENT, skyLook } from './sky-material.js';
import { sunDisc } from '../sky.js';
import { createTreeMesh, treeLook } from './tree-mesh.js';
import { createParkMesh } from './park-mesh.js';
import { sunVisibilityGrid } from './sun-visibility.js';
import { checkTextureBudget, addGpuBytes, terrainTextureBytes } from './gl-budget.js';
import { CAM_MODES } from '../../core/config.js';

const MAX_ANISOTROPY = 8; // the detail texture's anisotropic filtering, at most (grazing views of the ripples)

// A DataTexture of data (w × h texels) with the given formats, clamped, with no mipmaps, filter linear or nearest.
function dataTexture(THREE, data, w, h, format, type, internalFormat, linear) {
 const t = new THREE.DataTexture(data, w, h, format, type);
 t.internalFormat = internalFormat;
 t.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
 t.magFilter = t.minFilter;
 t.generateMipmaps = false;
 t.flipY = false;
 t.unpackAlignment = 1;
 t.colorSpace = THREE.NoColorSpace;
 t.needsUpdate = true;
 return t;
}

const NO_PAINT = 1; // texels a side of the empty paint texture on a map whose colour map is not built in GPU mode

// The painted features (the colour map's lift, park, village: until G5 makes them meshes) as {texture, w, h}: the
// procedural map's colour map, or one empty texel where there is none (a real map in GPU mode builds no colour map).
function paintTexture(THREE, view) {
 if (view.col0 === null) {
  const none = new Uint8Array(NO_PAINT * NO_PAINT * 4);
  return { texture: dataTexture(THREE, none, NO_PAINT, NO_PAINT, THREE.RGBAFormat, THREE.UnsignedByteType, 'RGBA8',
   false), w: NO_PAINT, h: NO_PAINT };
 }
 if (!view.colSnow) throw new Error('GL terrain: the colour map was built without its plain snow (keepSnow)');
 const w = view.map.width;
 const h = view.map.height;
 const data = bakePaint(view.col0, view.colSnow);
 return { texture: dataTexture(THREE, data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType, 'RGBA8', true), w, h };
}

// The tiling ripple and crust texture (detail-texture.js), mipmapped.
function detailTexture(THREE, renderer) {
 const detail = new THREE.DataTexture(makeDetailTexture(), DETAIL_SIZE, DETAIL_SIZE, THREE.RGBAFormat);
 detail.wrapS = THREE.RepeatWrapping;
 detail.wrapT = THREE.RepeatWrapping;
 detail.minFilter = THREE.LinearMipmapLinearFilter;
 detail.magFilter = THREE.LinearFilter;
 detail.generateMipmaps = true;
 detail.anisotropy = Math.min(MAX_ANISOTROPY, renderer.capabilities.getMaxAnisotropy());
 detail.colorSpace = THREE.NoColorSpace;
 detail.needsUpdate = true;
 return detail;
}

// The uniforms every level shares (one object each, so setting a value sets it for all levels). frame: the map's
// MapFrame (the rings' grid).
function sharedUniforms(THREE, tex, frame, terrain, look) {
 const s = snowLook(look, frame);
 const v3 = (a) => ({ value: new THREE.Vector3(a[0], a[1], a[2]) });
 const grid = sunVisibilityGrid(frame);
 const object = treeLook(look, frame); // the light on every GPU object (trees, park): sun-visibility.js
 return {
  uCam: { value: new THREE.Vector3() },
  uDir: { value: new THREE.Vector2() },
  uScreen: { value: new THREE.Vector4() },
  uClip: { value: new THREE.Vector3(CAM_MODES[0].fov, NEAR_M, FAR_M) },
  uCamGrid: { value: new THREE.Vector2() },
  uGridU: { value: new THREE.Vector2(frame.ux, frame.uy) },
  uGridV: { value: new THREE.Vector2(frame.vx, frame.vy) },
  uGridOrigin: { value: new THREE.Vector2(grid.origin[0], grid.origin[1]) },
  uObjSun: v3(object.sun),
  uObjSunLight: v3(object.sunLight),
  uMapSize: { value: new THREE.Vector2(terrain.bounds.width, terrain.bounds.length) },
  uTileH: { value: tex.rings.heights },
  uTileS: { value: tex.rings.surface },
  uTileA: { value: tex.rings.across },
  uTileSun: { value: null }, // the shadow pass's target (tile-textures.js), set once the pass is made
  uTexelMax: { value: tex.rings.texelMax },
  uRingSide: { value: tex.side },
  uPaint: { value: tex.paint.texture },
  uPaintSize: { value: new THREE.Vector2(tex.paint.w, tex.paint.h) },
  uDetail: { value: tex.detail },
  uSun: v3(s.sun),
  uShade: v3(s.shade),
  uLit: v3(s.lit),
  uGroomShade: v3(s.groomShade),
  uGroomLit: v3(s.groomLit),
  uRock: v3(s.rock),
  uSunTint: v3(s.sunTint),
  uFog: v3(s.fog),
  uCorduroy: { value: s.corduroy },
  uFar: { value: s.far },
  uFogLut: { value: s.fogLut },
  uShadowTint: v3(s.shadowTint),
  uRiderShadow: { value: new THREE.Vector4() },
  uRiderAxes: { value: new THREE.Vector4() },
 };
}

// A BufferGeometry of one clipmap level's grid.
function levelGeometry(THREE, hasHole) {
 const grid = levelGrid(CLIPMAP.cells, hasHole);
 const geo = new THREE.BufferGeometry();
 geo.setAttribute('position', new THREE.BufferAttribute(grid.positions, 3));
 geo.setIndex(new THREE.BufferAttribute(grid.index, 1));
 return geo;
}

// The clipmap levels as meshes in glScene, nearest first (so the depth test rejects what they cover); their materials.
function addLevels(THREE, glScene, shared) {
 const full = levelGeometry(THREE, false);
 const ring = levelGeometry(THREE, true);
 const materials = [];
 for (let level = 0; level < CLIPMAP.levels; level++) {
  const material = new THREE.RawShaderMaterial({
   glslVersion: THREE.GLSL3,
   vertexShader: SNOW_VERTEX,
   fragmentShader: SNOW_FRAGMENT,
   uniforms: {
    ...shared,
    uOrigin: { value: new THREE.Vector2() },
    uSpacing: { value: levelSpacing(level) },
    uLevel: { value: level },
   },
   side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(level === 0 ? full : ring, material);
  mesh.frustumCulled = false; // the vertex shader projects; three.js's camera knows nothing of it
  mesh.renderOrder = level;
  glScene.add(mesh);
  materials.push(material);
 }
 return materials;
}

// The sky: one screen-covering triangle at the far plane, drawn after the terrain where none is (depth test).
function addSky(THREE, glScene, look) {
 const s = skyLook(look.sky);
 const geo = new THREE.BufferGeometry();
 geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
 const material = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: SKY_VERTEX,
  fragmentShader: SKY_FRAGMENT,
  uniforms: {
   uStops: { value: s.stops },
   uStopCount: { value: s.count },
   uRows: { value: new THREE.Vector2() },
   uSun: { value: new THREE.Vector4() },
   uSunColour: { value: new THREE.Vector3(s.sunColour[0], s.sunColour[1], s.sunColour[2]) },
  },
  depthWrite: false,
 });
 const mesh = new THREE.Mesh(geo, material);
 mesh.frustumCulled = false;
 mesh.renderOrder = CLIPMAP.levels;
 glScene.add(mesh);
 return material;
}

/**
 * The GPU terrain on canvas (with its WebGL2 context gl) for the built world: the height and surface rings around the
 * camera (tile-rings.js, ADR 0015: about 2.6 MiB on the GPU whatever the map's size), the painted features of a
 * procedural map, and the meshes, built once. Returns {render(view, scene), bytes (terrainTextureBytes plus the
 * rings' CPU scratch and the trees' and the park's buffers), rings {now, spread: tiles baked}, restore() (re-bakes
 * the rings after a lost context), trees {drawCalls, trianglesPerTree, drawn, triangles: this frame's}, park
 * {drawCalls, triangles, kickers, rails, flags, drawn: features drawn this frame}}; render bakes the tiles the camera
 * needs and draws the terrain, sky and trees for the camera updateCamera() set, at the screen canvas's size (view.W
 * × view.Hh px). Throws if the GPU cannot hold the textures or they are over GL_TEXTURE_BUDGET_MB.
 * THREE: the three.js module (env.THREE).
 */
export function createGlTerrain(THREE, gl, canvas, view, scene) {
 const frame = scene.frame; // the map's own grid: the rings' (view.mapFrame is the colour map's, maybe a window)
 const sunGrid = sunOnGrid(scene.look.sky, frame);
 const rings = createTileRings({
  terrain: scene.terrain,
  frame,
  course: scene.course,
  treeArr: scene.treeArr,
  sun: sunGrid,
 });
 const paintW = view.col0 === null ? NO_PAINT : view.map.width;
 const paintH = view.col0 === null ? NO_PAINT : view.map.height;
 const largest = Math.max(paintW, paintH, rings.side);
 if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < largest) throw new Error('GL terrain: textures of ' + largest + ' px');
 const bytes = checkTextureBudget(terrainTextureBytes(rings.side, paintW, paintH, rings.cpuBytes));
 const renderer = new THREE.WebGLRenderer({
  canvas, context: gl, antialias: false, alpha: false, depth: true, stencil: true,
 });
 renderer.setPixelRatio(1);
 renderer.sortObjects = false;
 const ringTextures = createRingTextures(THREE, renderer, rings, rings.out);
 const tex = { rings: ringTextures, side: rings.side, paint: paintTexture(THREE, view), detail: detailTexture(THREE,
  renderer) };
 const shared = sharedUniforms(THREE, tex, frame, scene.terrain, scene.look);
 shared.uTileSun.value = ringTextures.bindSunPass(shared);
 const glScene = new THREE.Scene();
 const levels = addLevels(THREE, glScene, shared);
 const s = snowLook(scene.look, frame);
 const ribbon = createTrackRibbon(THREE, glScene, shared, view.trail, ribbonLook(s.shade, s.lit));
 const trees = createTreeMesh(THREE, glScene, shared, scene.treeArr, scene.terrain, scene.look, frame);
 const treeStats = { drawCalls: trees.drawCalls, trianglesPerTree: trees.triangles, drawn: 0, triangles: 0 };
 const park = createParkMesh(THREE, glScene, shared, scene.course, scene.terrain, scene.look, frame,
  scene.pistePoles);
 const parkStats = { drawCalls: park.drawCalls, triangles: park.triangles, kickers: park.counts.kickers,
  rails: park.counts.rails, flags: park.counts.flags, drawn: 0 };
 const sky = addSky(THREE, glScene, scene.look);
 const unused = new THREE.Camera(); // three.js wants one; the shaders project for themselves
 const proj = createProjection();
 const at = { u: 0, v: 0 };
 const rs = { du: 0, dv: 0, axisU: 0, axisV: 0, along: 1, across: 1, strength: 0, soft: 0 };
 const ground = { u: 0, v: 0 };
 const origin = { u: 0, v: 0 };
 function render(v, sc) {
  const p = setProjection(proj, sc.camera, v.W, v.Hh);
  if (canvas.width !== v.W || canvas.height !== v.Hh) renderer.setSize(v.W, v.Hh, false);
  frame.toGrid(p.x, p.y, at);
  shared.uCamGrid.value.set(at.u, at.v);
  rings.update(p.x, p.y, ringTextures.upload); // the tiles this camera reads, now; the rest a few phases a frame
  ringTextures.flushSun(); // the new tiles' cast shadows, read through every ring that is up
  shared.uCam.value.set(p.x, p.y, p.height);
  shared.uDir.value.set(p.dirX, p.dirY);
  shared.uScreen.value.set(p.focalC, p.rowC, p.W, p.Hh);
  shared.uClip.value.x = p.fov; // the camera mode's field of view (rad)
  for (let level = 0; level < levels.length; level++) {
   levelOrigin(level, at.u, at.v, origin);
   levels[level].uniforms.uOrigin.value.set(origin.u, origin.v);
  }
  const disc = sunDisc(sc.look.sky, sc.camera, v.W, v.Hh, sc.frame, v.sun);
  sky.uniforms.uRows.value.set(Math.max(1, p.rowC), p.Hh);
  sky.uniforms.uSun.value.set(disc.X, disc.Y, disc.r, disc.on ? 1 : 0);
  // the rider's shadow: read-only on the drawn pose (view.drawn: x, y m, z m above the ground)
  frame.toGrid(v.drawn.x, v.drawn.y, ground);
  riderShadow(v.drawn.z, sunGrid, rs);
  shared.uRiderShadow.value.set(ground.u + rs.du, ground.v + rs.dv, rs.strength, rs.soft);
  shared.uRiderAxes.value.set(rs.axisU, rs.axisV, rs.along, rs.across);
  ribbon.update(v.trail);
  treeStats.drawn = trees.update(sc.camera);
  treeStats.triangles = treeStats.drawn * trees.triangles;
  parkStats.drawn = park.update(sc.camera);
  renderer.render(glScene, unused);
 }
 return {
  render,
  restore: rings.invalidate,
  rings: rings.stats,
  bytes: addGpuBytes(addGpuBytes(bytes, trees.bytes), park.bytes),
  trees: treeStats,
  park: parkStats,
 };
}
