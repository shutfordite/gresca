// The sun visibility on the ground as one lighting path for every GPU object: the GLSL chunk the tree and park
// shaders include (the terrain's cast shadow from the sun ring times the trees' shadows in the surface ring, as the
// snow reads them; tile-textures.js), and its pure JS mirror (world xy to the rings' grid) for tests.
import { TILE_GLSL } from './tile-textures.js';
import { SURFACE_LEVELS } from './tile-bake.js';

/**
 * GLSL: sunVisibilityAt(world xy m) -> 0..1 (1 in full sun) on the ground there: the same rings the snow reads, at the
 * finest level that holds the point. Uniforms: TILE_GLSL's, uGridOrigin (world m of grid (0, 0)), uGridU and uGridV
 * (world unit vectors of grid +u, +v). Either stage can include it (the snow's shaders do not: they have their own).
 */
export const SUN_VISIBILITY_GLSL = `
${TILE_GLSL}
uniform vec2 uGridOrigin;
uniform vec2 uGridU;
uniform vec2 uGridV;
float sunVisibilityAt(vec2 world) {
 vec2 d = world - uGridOrigin;
 vec2 grid = vec2(dot(d, uGridU), dot(d, uGridV));
 int level = tileLevel(grid);
 float trees = level < ${SURFACE_LEVELS} ? tileSurface(grid, level).g : 1.0;
 return tileSun(grid, level) * trees;
}
`;

/**
 * GLSL: sunLit(normal, ambient, visibility) -> the light on a surface (0..1 RGB): the ambient (shade) up to the sun's
 * colour as the surface faces the sun, scaled by the visibility. Uniforms: uObjSun (unit vector toward the sun, world),
 * uObjSunLight (the sun's colour over its brightest channel).
 */
export const SUN_LIGHT_GLSL = `
uniform vec3 uObjSun;
uniform vec3 uObjSunLight;
vec3 sunLit(vec3 n, vec3 ambient, float visibility) {
 float facing = clamp(dot(n, uObjSun), 0.0, 1.0);
 return mix(ambient, uObjSunLight, facing * visibility);
}
`;

/**
 * The rings' grid point (u, v m) of world point (x, y) m, into out {u, v}: where sunVisibilityAt() reads. frame: the
 * map's MapFrame. Allocates nothing.
 */
export function ringGridOf(frame, x, y, out) {
 const dx = x - frame.originX;
 const dy = y - frame.originY;
 out.u = dx * frame.ux + dy * frame.uy;
 out.v = dx * frame.vx + dy * frame.vy;
 return out;
}

/**
 * The uniform values the chunk needs from the map: {origin [x, y], gridU [x, y], gridV [x, y]} (world m and unit
 * vectors). Pure.
 */
export function sunVisibilityGrid(frame) {
 return { origin: [frame.originX, frame.originY], gridU: [frame.ux, frame.uy], gridV: [frame.vx, frame.vy] };
}

/**
 * The uniforms SUN_VISIBILITY_GLSL reads, picked from the terrain's shared uniforms (gl-renderer.js): one object each,
 * so the objects follow the snow's rings and camera.
 */
export function sunVisibilityUniforms(shared) {
 return {
  uTileH: shared.uTileH,
  uTileS: shared.uTileS,
  uCamGrid: shared.uCamGrid,
  uMapSize: shared.uMapSize,
  uTileSun: shared.uTileSun,
  uTexelMax: shared.uTexelMax,
  uRingSide: shared.uRingSide,
  uSun: shared.uSun,
  uGridOrigin: shared.uGridOrigin,
  uGridU: shared.uGridU,
  uGridV: shared.uGridV,
 };
}
