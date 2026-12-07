// The GPU terrain's texture memory: the bytes of every texture it makes, from the rings' size and formats, and the
// budget they must fit (docs/adr/0008-three-js-gpu-renderer.md, docs/adr/0015-whole-mountain-tiles.md). Pure.
import { DETAIL_SIZE } from './detail-texture.js';
import { TILE_LEVELS } from '../../world/height-tiles.js';
import { SURFACE_LEVELS } from './tile-bake.js';

const MIB = 1048576; // bytes in one MiB
/** The most GPU texture memory the terrain may use, MiB (1 MiB = 1048576 B): the procedural map takes about 12. */
export const GL_TEXTURE_BUDGET_MB = 64;
export const GL_TEXTURE_BUDGET_BYTES = GL_TEXTURE_BUDGET_MB * MIB; // bytes

// Bytes per texel of each texture (gl-renderer.js, tile-textures.js).
const HEIGHT_BYTES = 4;  // R32F, one 32-bit float: the height rings, TILE_LEVELS layers
const SURFACE_BYTES = 4; // RGBA8: groomed, the trees' sun visibility, loose snow, spare; SURFACE_LEVELS layers
const ACROSS_BYTES = 2;  // R16F, one half float: the piste's across coordinate, level 0's ring only
const SUN_BYTES = 1;     // R8: the terrain's cast shadows (drawn on the GPU), SURFACE_LEVELS layers
const PAINT_BYTES = 4;   // RGBA8: the colour map and its feature weight (a procedural map's painted features, G5)
const DETAIL_BYTES = 4;  // RGBA8, with a mipmap chain
const MIPMAP_CHAIN = 4 / 3; // a full mipmap chain adds a third

/**
 * The texture memory (bytes) of the GPU terrain: rings of ringSide x ringSide texels (tile-rings.js side), a paint
 * texture of paintW x paintH texels (1 x 1 on a real map) and the detail texture. Returns {gpuBytes (all textures on
 * the GPU, the detail texture with its mipmaps), cpuBytes (what is kept on the CPU: the paint and detail textures'
 * copies and ringCpuBytes, the rings' scratch and indexes; the rings keep no copy, a lost context re-bakes them)}.
 */
export function terrainTextureBytes(ringSide, paintW, paintH, ringCpuBytes = 0) {
 const ringTexels = ringSide * ringSide;
 const rings = ringTexels * (TILE_LEVELS * HEIGHT_BYTES + SURFACE_LEVELS * (SURFACE_BYTES + SUN_BYTES) + ACROSS_BYTES);
 const paint = paintW * paintH * PAINT_BYTES;
 const detailTexels = DETAIL_SIZE * DETAIL_SIZE;
 return {
  gpuBytes: rings + paint + Math.round(detailTexels * DETAIL_BYTES * MIPMAP_CHAIN),
  cpuBytes: ringCpuBytes + paint + detailTexels * DETAIL_BYTES,
 };
}

/** True if a terrain's texture bytes ({gpuBytes, cpuBytes}, terrainTextureBytes) fit GL_TEXTURE_BUDGET_MB. */
export function fitsTextureBudget(bytes) {
 return bytes.gpuBytes <= GL_TEXTURE_BUDGET_BYTES;
}

/** Throws if a terrain's texture bytes (terrainTextureBytes) are over the budget; else returns them. */
export function checkTextureBudget(bytes) {
 if (!fitsTextureBudget(bytes)) {
  const mib = Math.ceil(bytes.gpuBytes / MIB);
  throw new Error('GL terrain: textures need ' + mib + ' MiB, over the ' + GL_TEXTURE_BUDGET_MB + ' MiB budget');
 }
 return bytes;
}

/**
 * The sum of two byte reports {gpuBytes, cpuBytes} (the terrain's textures and the trees' buffers). Throws if the GPU
 * total is over GL_TEXTURE_BUDGET_MB: the trees' buffers count against the same budget.
 */
export function addGpuBytes(a, b) {
 const sum = { gpuBytes: a.gpuBytes + b.gpuBytes, cpuBytes: a.cpuBytes + b.cpuBytes };
 if (sum.gpuBytes > GL_TEXTURE_BUDGET_BYTES) {
  throw new Error('GL terrain: textures and trees need ' + Math.ceil(sum.gpuBytes / MIB) + ' MiB, over the ' +
   GL_TEXTURE_BUDGET_MB + ' MiB budget');
 }
 return sum;
}
