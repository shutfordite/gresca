// The spray on the GPU (G6): one instanced draw of round puffs, placed and sized as the 2D overlay drew them
// (draw.js drawSpray: sprites.js projectInto, the same fade and growth), depth-tested against the terrain, trees and
// park. Reads the sim's pool (sim/particles.js sprayPool) and fills preallocated typed arrays: no per-frame allocation.
import { MAX_PARTICLES } from '../../core/config.js';
import { projectInto, createProjection } from '../sprites.js';
import { riderMetrePx } from './gl-projection.js';
import { ndcDepth, RIDER_SPRITE } from './rider-sprite.js';

const SPRAY_NEAR_SCALE = 0.6; // times the rider's px per m: spray nearer the camera grows no bigger (draw.js's)
const PUFF_FLOATS = 4;        // per puff: X, Y (canvas px), radius (px), opacity
const EDGE_PX = 1;            // px, the quad reaches this past the puff's radius for its antialiased edge

/**
 * Fills puffs (Float32Array, PUFF_FLOATS a puff) and depths (Float32Array, NDC z) from pool (sprayPool: count, x, y, z,
 * t, life, r) for camera (view/camera.js), with the ground from terrain.height and opacity from the Look's spray
 * (look.sprites.spray.maxAlpha). P: a reused projection. Returns the number of puffs in view.
 */
export function fillSpray(puffs, depths, pool, camera, terrain, maxAlpha, P) {
 const most = riderMetrePx(camera) * SPRAY_NEAR_SCALE; // px per m: puffs nearer the camera
 let n = 0;
 for (let i = 0; i < pool.count; i++) {
  const t = pool.t[i], life = pool.life[i], r = pool.r[i] || 1;
  if (!projectInto(camera, pool.x[i], pool.y[i], terrain.height(pool.x[i], pool.y[i]) + pool.z[i], P)) continue;
  const k = t / life;
  const fade = r > 1 ? (1 - k) * (1 - k * 0.5) : 1 - k; // a plume hangs, then thins
  const o = n * PUFF_FLOATS;
  puffs[o] = P.X;
  puffs[o + 1] = P.Y;
  puffs[o + 2] = Math.max(1, Math.min(P.s, most) * r * (0.2 + 0.5 * k));
  puffs[o + 3] = maxAlpha * fade;
  depths[n] = ndcDepth(P.f - RIDER_SPRITE.DEPTH_BIAS_M); // like the rider: puffs at the feet stay over the snow
  n++;
 }
 return n;
}

const VERTEX = `
precision highp float;
in vec3 position;  // the quad's corner, -1..1
in vec4 aPuff;     // X, Y (canvas px from the top left), radius (px), opacity
in float aDepth;   // NDC depth
uniform vec2 uSize; // canvas W, Hh (px)
out vec2 vPx;      // px from the puff's centre
out float vRadius;
out float vAlpha;
void main() {
 vec2 px = position.xy * (aPuff.z + ${EDGE_PX.toFixed(1)});
 vPx = px;
 vRadius = aPuff.z;
 vAlpha = aPuff.w;
 vec2 at = aPuff.xy + px;
 gl_Position = vec4(at.x / uSize.x * 2.0 - 1.0, 1.0 - at.y / uSize.y * 2.0, aDepth, 1.0);
}
`;

const FRAGMENT = `
precision highp float;
uniform vec3 uColour; // the Look's spray colour, 0..1
in vec2 vPx;
in float vRadius;
in float vAlpha;
out vec4 colour;
void main() {
 float a = vAlpha * clamp(vRadius + 0.5 - length(vPx), 0.0, 1.0);
 if (a <= 0.0) discard;
 colour = vec4(uColour * a, a); // premultiplied
}
`;

/**
 * The spray's instanced mesh in glScene (renderOrder: after the terrain, trees and park, before the rider). look: the
 * Look (sprites.spray). Returns {update(view, scene): fills the instances from scene.spray's pool, drawn: puffs this
 * frame, bytes: {gpuBytes, cpuBytes} of its buffers}.
 */
export function createSprayMesh(THREE, glScene, look, renderOrder) {
 const spray = look.sprites.spray;
 const puffs = new Float32Array(MAX_PARTICLES * PUFF_FLOATS);
 const depths = new Float32Array(MAX_PARTICLES);
 const geo = new THREE.InstancedBufferGeometry();
 geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
 geo.setIndex([0, 1, 2, 2, 1, 3]);
 const puffAttr = new THREE.InstancedBufferAttribute(puffs, PUFF_FLOATS);
 const depthAttr = new THREE.InstancedBufferAttribute(depths, 1);
 puffAttr.setUsage(THREE.DynamicDrawUsage);
 depthAttr.setUsage(THREE.DynamicDrawUsage);
 geo.setAttribute('aPuff', puffAttr);
 geo.setAttribute('aDepth', depthAttr);
 geo.instanceCount = 0;
 const uniforms = {
  uSize: { value: new THREE.Vector2(1, 1) },
  uColour: { value: new THREE.Vector3(spray.rgb[0] / 255, spray.rgb[1] / 255, spray.rgb[2] / 255) },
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
 const mesh = new THREE.Mesh(geo, material);
 mesh.frustumCulled = false;
 mesh.renderOrder = renderOrder;
 glScene.add(mesh);
 const P = createProjection();
 const size = puffs.byteLength + depths.byteLength;
 const out = { update, drawn: 0, bytes: { gpuBytes: size, cpuBytes: size } };

 function update(view, scene, pool) {
  const n = fillSpray(puffs, depths, pool, scene.camera, scene.terrain, spray.maxAlpha, P);
  uniforms.uSize.value.set(view.W, view.Hh);
  geo.instanceCount = n;
  mesh.visible = n > 0;
  if (n > 0) {
   puffAttr.clearUpdateRanges();
   puffAttr.addUpdateRange(0, n * PUFF_FLOATS);
   puffAttr.needsUpdate = true;
   depthAttr.clearUpdateRanges();
   depthAttr.addUpdateRange(0, n);
   depthAttr.needsUpdate = true;
  }
  out.drawn = n;
 }
 return out;
}
