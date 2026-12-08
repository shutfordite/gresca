// The park mesh's building blocks (boot only): the growing vertex lists, vectors, flat quads and beams that
// park-mesh.js, park-jump-mesh.js and park-rail-mesh.js build the park from. Pure; allocates freely (never per frame).

// Growing lists of the mesh being built (boot only).
export function newBuild() {
 return { positions: [], normals: [], colours: [], indices: [], features: [] };
}

export function pushVertex(g, p, n, c) {
 g.positions.push(p[0], p[1], p[2]);
 g.normals.push(n[0], n[1], n[2]);
 g.colours.push(c[0], c[1], c[2]);
 return g.positions.length / 3 - 1;
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => {
 const l = Math.hypot(a[0], a[1], a[2]) || 1;
 return [a[0] / l, a[1] / l, a[2] / l];
};

// A flat quad of corners a, b, c, d (in order around it) facing n (unit): wound counter-clockwise seen from n's side.
export function addQuad(g, a, b, c, d, n, col) {
 const facing = dot(cross(sub(b, a), sub(c, a)), n) >= 0;
 const o = facing ? [a, b, c, d] : [a, d, c, b];
 const v = o.map((p) => pushVertex(g, p, n, col));
 g.indices.push(v[0], v[1], v[2], v[0], v[2], v[3]);
}

// A beam from a to b (m, [x, y, z]) of half width hw (across, horizontal) and half height ht, flat-shaded, with every
// face but the underside. side: the horizontal direction across the beam (default: from the beam's own direction).
export function addBeam(g, a, b, hw, ht, col, side = null) {
 const dir = unit(sub(b, a));
 const across = side ?? (Math.hypot(dir[0], dir[1]) > 1e-6 ? unit(cross(dir, [0, 0, 1])) : [1, 0, 0]);
 const up = unit(cross(across, dir));
 const corner = (p, sa, su) => [p[0] + across[0] * hw * sa + up[0] * ht * su, p[1] + across[1] * hw * sa +
  up[1] * ht * su, p[2] + across[2] * hw * sa + up[2] * ht * su];
 const a00 = corner(a, -1, -1);
 const a10 = corner(a, 1, -1);
 const a11 = corner(a, 1, 1);
 const a01 = corner(a, -1, 1);
 const b00 = corner(b, -1, -1);
 const b10 = corner(b, 1, -1);
 const b11 = corner(b, 1, 1);
 const b01 = corner(b, -1, 1);
 addQuad(g, a01, a11, b11, b01, up, col);
 addQuad(g, a10, a11, b11, b10, across, col);
 addQuad(g, a00, a01, b01, b00, across.map((x) => -x), col);
 addQuad(g, a00, a10, a11, a01, dir.map((x) => -x), col);
 addQuad(g, b00, b10, b11, b01, dir, col);
}

const GRADIENT_STEP_M = 0.5; // m, the step the ground's normal is measured over

/** The ground's unit normal [x, y, z] at (x, y) m from the terrain's height. */
export function groundNormal(terrain, x, y) {
 const e = GRADIENT_STEP_M;
 const gx = (terrain.height(x + e, y) - terrain.height(x - e, y)) / (2 * e);
 const gy = (terrain.height(x, y + e) - terrain.height(x, y - e)) / (2 * e);
 return unit([-gx, -gy, 1]);
}

/** Opens a feature: returns where its triangles start, to close with endFeature(). */
export const beginFeature = (g) => g.indices.length;

/** Closes a feature: its centre (x, y m), radius (m) and kind, with the index range it added. */
export function endFeature(g, start, x, y, radius, kind) {
 g.features.push(x, y, radius, start, g.indices.length - start, kind);
}

/** A quad a, b, c, d (in order around it) facing the side hint (a vector) points to: flat normal, wound to match. */
export function quadOut(g, a, b, c, d, hint, col) {
 const n = unit(cross(sub(b, a), sub(d, a)));
 addQuad(g, a, b, c, d, dot(n, hint) < 0 ? n.map((x) => -x) : n, col);
}
