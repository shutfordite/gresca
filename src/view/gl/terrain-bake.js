// Half-float packing for the GL terrain's R16F uploads. Pure: typed arrays in, typed arrays out, no GL. (Heights, slopes,
// relief, groomed, the trees' shadows and the piste come from the rings: tile-bake.js, ADR 0015; the lift, village and
// finish are meshes: landmark-mesh.js.)

// The IEEE half-float bits of the 32-bit float whose bits are b, rounded to nearest.
function halfBits(b) {
 const sign = (b >>> 16) & 0x8000;
 const e = (b >>> 23) & 0xff;
 const m = b & 0x7fffff;
 if (e === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
 const he = e - 127 + 15;
 if (he >= 0x1f) return sign | 0x7c00;
 if (he <= 0) {
  if (he < -10) return sign;
  const mm = (m | 0x800000) >>> (1 - he);
  return sign | ((mm + 0x1000) >>> 13);
 }
 return sign | ((he << 10) + ((m + 0x1000) >>> 13));
}

/** The numbers of src as half-float bits (Uint16Array, same length; into out if given): RG16F / R16F uploads. */
export function halfArray(src, out = new Uint16Array(src.length)) {
 const f32 = new Float32Array(1);
 const u32 = new Uint32Array(f32.buffer);
 for (let k = 0; k < src.length; k++) {
  f32[0] = src[k];
  out[k] = halfBits(u32[0]);
 }
 return out;
}
