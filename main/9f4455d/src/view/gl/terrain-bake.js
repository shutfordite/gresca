// The GL terrain's painted features, baked once at boot from the colour map (a procedural map's lift, park, village and
// finish, until G5 makes them meshes), and half-float packing for the R16F uploads. Pure: typed arrays in, typed
// arrays out, no GL. Heights, slopes, relief, groomed, the trees' shadows and the piste come from the rings now
// (tile-bake.js, ADR 0015). Memory on the procedural map: paint 9.8 MB (RGBA8, 1000 × 2450) on the GPU and a CPU copy.

const FEATURE_MIN_DIFF = 3;     // 0..255, a colour map texel this far from plain snow in any channel is a feature
const FEATURE_FULL_DIFF = 24;   // 0..255, and this far is fully a feature

/** 0..255: how much a colour map texel (col0) differs from plain snow (snow), as a feature weight. */
export function featureWeight(col0, snow, o) {
 const d = Math.max(Math.abs(col0[o] - snow[o]), Math.abs(col0[o + 1] - snow[o + 1]),
  Math.abs(col0[o + 2] - snow[o + 2]));
 if (d < FEATURE_MIN_DIFF) return 0;
 return Math.min(255, Math.round((d - FEATURE_MIN_DIFF) / (FEATURE_FULL_DIFF - FEATURE_MIN_DIFF) * 255));
}

/**
 * The painted features, RGBA bytes: the colour map as built (col0, RGBA) with a = featureWeight against its plain
 * snow (snow, RGBA, the same size). A new array; col0 is left as it is.
 */
export function bakePaint(col0, snow) {
 const out = new Uint8Array(col0.length);
 out.set(col0);
 for (let o = 0; o < out.length; o += 4) out[o + 3] = featureWeight(col0, snow, o);
 return out;
}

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
