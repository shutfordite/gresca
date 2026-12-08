// The rider on the GPU (G6): the Hanga rider drawn as before (draw.js drawRiderAt, rider-draw.js) into a small 2D
// canvas, uploaded as a texture on a camera-facing quad at the rider's depth, so trees, kickers and rails nearer the
// camera hide it. The quad sits on whole canvas pixels and samples its texels one to one: the rider looks as it did on
// the 2D overlay. One canvas and one texture, reused every frame (a new pair only when the rider grows past them).
import { NEAR_M, FAR_M } from './gl-projection.js';
import { RIDER_SCALE } from '../../core/config.js';
import { drawRiderAt, riderFeetY, riderMetrePx, WIPEOUT_PIVOT } from '../draw.js';

/** Tunables of the rider's quad. Lengths in metres (the rider's draw scale where said), px canvas pixels. */
export const RIDER_SPRITE = Object.freeze({
 // rider-scale m around the wipeout pivot that hold every pose (Node: the draw lists of every scene reach about
 // 1.25; flips, skis and the powder mound stay inside 2)
 BOX_M: 2,
 MARGIN_PX: 4,       // px added on every side: the key line and the antialiased edge
 GROW_PX: 64,        // px, the canvas grows in steps of this (the camera's back eases between modes)
 // m nearer the camera than the rider the quad's depth is: the board, the powder mound and the spray below the feet
 // stay over the snow just in front of them (the low chase camera sees about 1 m of ground under the board), while a
 // tree, kicker or rail further in front hides the rider
 DEPTH_BIAS_M: 3,
});

/** The depth buffer value (NDC z, -1 near .. 1 far) of a point f m along the view, as PROJECT_GLSL writes it. */
export function ndcDepth(f) {
 const g = Math.max(NEAR_M, f);
 return ((FAR_M + NEAR_M) / (FAR_M - NEAR_M) * g - 2 * FAR_M * NEAR_M / (FAR_M - NEAR_M)) / g;
}

/** px, the side of the square canvas that holds the rider drawn at m px per rider metre, before growing in steps. */
export function riderBoxPx(m) {
 return 2 * Math.ceil(RIDER_SPRITE.BOX_M * m + RIDER_SPRITE.MARGIN_PX);
}

/**
 * Where the rider's quad goes this frame, into out {left, top (canvas px, whole), x, y (px: the feet in the quad's
 * canvas), f (m along the view, the rider's distance less the bias)}, for a canvas of side px. Reads view.drawn,
 * view.groundM and the camera (scene.camera); the feet are where the 2D overlay drew them (view.W / 2, the snow line).
 */
export function placeRider(view, camera, side, out) {
 const fx = view.W / 2;
 const fy = riderFeetY(camera, view.groundM);
 const mf = riderMetrePx(camera);
 const cy = fy - view.drawn.z * mf - WIPEOUT_PIVOT * mf * RIDER_SCALE; // the pivot: the box's centre
 out.left = Math.floor(fx) - side / 2;
 out.top = Math.floor(cy) - side / 2;
 out.x = fx - out.left;
 out.y = fy - out.top;
 const f = (view.drawn.x - camera.x) * camera.dirX + (view.drawn.y - camera.y) * camera.dirY;
 out.f = f - RIDER_SPRITE.DEPTH_BIAS_M;
 return out;
}

const VERTEX = `
precision highp float;
in vec3 position; // the quad's corner, 0..1 (y up)
uniform vec4 uRect; // NDC left, bottom, right, top
uniform float uZ;   // NDC depth
out vec2 vUv;
void main() {
 vUv = position.xy;
 gl_Position = vec4(mix(uRect.xy, uRect.zw, position.xy), uZ, 1.0);
}
`;

const FRAGMENT = `
precision highp float;
uniform sampler2D uRider; // the 2D canvas, premultiplied alpha
in vec2 vUv;
out vec4 colour;
void main() {
 vec4 c = texture(uRider, vUv);
 if (c.a <= 0.0) discard;
 colour = c;
}
`;

// A texture of canvas: nearest texels (the quad is pixel-aligned), no mipmaps, premultiplied as the canvas keeps it,
// the canvas's sRGB bytes passed through as the 2D overlay's were.
function riderTexture(THREE, canvas) {
 const t = new THREE.CanvasTexture(canvas);
 t.minFilter = THREE.NearestFilter;
 t.magFilter = THREE.NearestFilter;
 t.generateMipmaps = false;
 t.premultiplyAlpha = true;
 t.colorSpace = THREE.NoColorSpace;
 return t;
}

/**
 * The rider's quad in glScene, drawn after renderOrder's objects (the terrain, trees and park), depth-tested and not
 * writing depth. doc makes the 2D canvas. Returns {update(view, scene, dt): steps the animation, draws the rider
 * into the canvas and places the quad (call once a frame, before the GL render), place {left, top, x, y, f}, canvas
 * (the 2D canvas), bytes (its texture's, at most)}.
 */
export function createRiderSprite(THREE, glScene, doc, renderOrder) {
 const canvas = doc.createElement('canvas');
 canvas.width = 0;
 canvas.height = 0;
 const ctx = canvas.getContext('2d');
 const uniforms = {
  uRect: { value: new THREE.Vector4() },
  uZ: { value: 1 },
  uRider: { value: null },
 };
 const material = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: VERTEX,
  fragmentShader: FRAGMENT,
  uniforms,
  transparent: true,
  depthTest: true,
  depthWrite: false,
  side: THREE.DoubleSide, // the quad is placed in canvas px, y down: either winding
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
 });
 const geo = new THREE.BufferGeometry();
 geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
 geo.setIndex([0, 1, 2, 2, 1, 3]);
 const mesh = new THREE.Mesh(geo, material);
 mesh.frustumCulled = false;
 mesh.renderOrder = renderOrder;
 glScene.add(mesh);
 const place = { left: 0, top: 0, x: 0, y: 0, f: 0 };
 const sprite = { update, place, canvas, bytes: 0 };

 // A bigger canvas (and so a new texture: three.js keeps a texture's size) when the rider outgrows this one.
 function fit(side) {
  if (canvas.width >= side) return;
  const grown = Math.ceil(side / RIDER_SPRITE.GROW_PX) * RIDER_SPRITE.GROW_PX;
  canvas.width = grown;
  canvas.height = grown;
  if (uniforms.uRider.value !== null) uniforms.uRider.value.dispose();
  uniforms.uRider.value = riderTexture(THREE, canvas);
  sprite.bytes = grown * grown * 4;
 }

 function update(view, scene, dt) {
  const camera = scene.camera;
  fit(riderBoxPx(riderMetrePx(camera) * RIDER_SCALE));
  const side = canvas.width;
  placeRider(view, camera, side, place);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, side, side);
  drawRiderAt(ctx, view, scene, dt, place.x, place.y, false); // the GPU terrain shades the shadow (rider-shadow.js)
  uniforms.uRider.value.needsUpdate = true;
  const W = view.W;
  const H = view.Hh;
  uniforms.uRect.value.set(2 * place.left / W - 1, 1 - 2 * (place.top + side) / H,
   2 * (place.left + side) / W - 1, 1 - 2 * place.top / H);
  uniforms.uZ.value = ndcDepth(place.f);
 }
 return sprite;
}
