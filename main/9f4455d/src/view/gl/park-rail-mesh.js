// Rails and boxes of the park on the GPU (K4, spec v1.6): a rail is a steel tube swept along its world points (bent at
// kinks and bends, a highlight along the top, grip tape at each leg) on legs with foot plates and wooden skids; a box
// is a dark deck with orange edge strips on blue sides, a darker end and plinth blocks. Colours and sizes are the
// Look's (look.park). Pure parts only: the mesh is built once at boot (park-mesh.js buildParkMesh).
import { hexRgb } from '../look/look.js';
import { pushVertex, sub, cross, unit, dot, addBeam, quadOut, beginFeature, endFeature } from './mesh-build.js';

/** Tunables of the rails and boxes. Lengths are metres. */
export const RAIL_LOOK = Object.freeze({
 SIDES: 8,               // corners of a tube's cross-section
 MITRE_MAX: 1.5,         // most a bend widens a tube or deck at its corner (1 / cos of half the turn, capped)
 BOX_BODY_M: 0.2,        // m, how far a box's blue sides reach below its deck (the spec has no figure)
 LEG_SINK_M: 0.1,        // m, how far a leg or plinth goes into the snow
 FOOT_PLATE_HALF_M: 0.01, // m, half the thickness of a leg's foot plate
 MIN_LEG_M: 0.02,        // m, a leg shorter than this is not drawn (the rail lies on the snow)
 END_LEG_MIN_GAP_M: 0.8, // m, a leg this near the end is replaced by the end's own
 CULL_MARGIN_M: 2,       // m, extra radius a rail is kept in view for
});

const unitRgb = (hex) => hexRgb(hex).map((c) => c / 255);

/** The Look's rail and box colours as 0..1 RGB, by part. Pure. */
export function railLook(look) {
 const R = look.park.rail;
 const B = look.park.box;
 return {
  steel: unitRgb(R.tube.colour), steelShade: unitRgb(R.tube.shade), highlight: unitRgb(R.tube.highlight),
  tape: unitRgb(R.tube.tape.colour), leg: unitRgb(R.legs.colour), legShade: unitRgb(R.legs.shade),
  skid: unitRgb(R.base.colour), boxTop: unitRgb(B.top.colour), boxEdge: unitRgb(B.top.edge),
  boxSide: unitRgb(B.side.colour), boxEnd: unitRgb(B.side.end), plinth: unitRgb(B.legs.colour),
 };
}

// Where the legs stand along a line of length total (m): both ends and every everyM between.
function legPositions(total, everyM) {
 const out = [0];
 for (let at = everyM; at < total - RAIL_LOOK.END_LEG_MIN_GAP_M; at += everyM) out.push(at);
 out.push(total);
 return out;
}

// The line's points as [x, y, z] with z lowered by drop, and the arc length m up to each point.
function lineOf(world, drop) {
 const points = world.map((p) => [p.x, p.y, p.z - drop]);
 const arc = [0];
 for (let i = 1; i < points.length; i++) {
  arc.push(arc[i - 1] + Math.hypot(...sub(points[i], points[i - 1])));
 }
 return { points, arc };
}

// The point at arc length t m on the line, and the unit direction of the segment it lies on.
function lineAt(line, t) {
 let i = 0;
 while (i + 2 < line.arc.length && t > line.arc[i + 1]) i++;
 const a = line.points[i];
 const b = line.points[i + 1];
 const f = (t - line.arc[i]) / ((line.arc[i + 1] - line.arc[i]) || 1);
 return { p: a.map((v, k) => v + (b[k] - v) * f), dir: unit(sub(b, a)), segment: i };
}

// The unit tangent at a point of the line: the average of the directions each side of a corner.
function cornerTangent(line, i) {
 const dirs = [];
 if (i > 0) dirs.push(unit(sub(line.points[i], line.points[i - 1])));
 if (i + 1 < line.points.length) dirs.push(unit(sub(line.points[i + 1], line.points[i])));
 return dirs.length === 1 ? dirs[0] : unit([dirs[0][0] + dirs[1][0], dirs[0][1] + dirs[1][1], dirs[0][2] + dirs[1][2]]);
}

// How much wider a cross-section must be at a corner with tangent t between segments in directions a and b.
const mitre = (t, a) => Math.min(RAIL_LOOK.MITRE_MAX, 1 / Math.max(1 / RAIL_LOOK.MITRE_MAX, dot(t, a)));

// A ring of the tube's corners at p with tangent t, radius r (scaled by scale): pushes SIDES vertices (smooth normals
// out of the tube) in colours (one per corner) and returns their indices.
function pushRing(g, p, t, r, scale, colours) {
 const S = RAIL_LOOK.SIDES;
 const across = Math.hypot(t[0], t[1]) > 1e-6 ? unit(cross(t, [0, 0, 1])) : [1, 0, 0];
 const up = unit(cross(across, t));
 const ring = [];
 for (let k = 0; k < S; k++) {
  const a = 2 * Math.PI * k / S;
  const n = [0, 1, 2].map((c) => across[c] * Math.cos(a) + up[c] * Math.sin(a));
  ring.push(pushVertex(g, [p[0] + n[0] * r * scale, p[1] + n[1] * r * scale, p[2] + n[2] * r * scale], n, colours[k]));
 }
 return ring;
}

// A triangle of vertex indices wound to face along hint (a vertex normal).
function pushTriOut(g, i, j, k, hint) {
 const at = (v) => [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2]];
 const n = cross(sub(at(j), at(i)), sub(at(k), at(i)));
 if (dot(n, hint) >= 0) g.indices.push(i, j, k);
 else g.indices.push(i, k, j);
}

// The tube from ring a to ring b (index lists), and the outward normal of each corner from the first ring.
function bridgeRings(g, a, b) {
 const S = RAIL_LOOK.SIDES;
 for (let k = 0; k < S; k++) {
  const n = [g.normals[a[k] * 3], g.normals[a[k] * 3 + 1], g.normals[a[k] * 3 + 2]];
  const k2 = (k + 1) % S;
  pushTriOut(g, a[k], a[k2], b[k2], n);
  pushTriOut(g, a[k], b[k2], b[k], n);
 }
}

// A flat cap closing a ring (a fan to its middle), facing along dir.
function capRing(g, ring, centre, dir, colour) {
 const c = pushVertex(g, centre, dir, colour);
 for (let k = 0; k < ring.length; k++) pushTriOut(g, c, ring[k], ring[(k + 1) % ring.length], dir);
}

// The colour of each corner of a steel ring: the highlight on top, the shade below, steel between.
function steelCorners(C, bandColour) {
 const S = RAIL_LOOK.SIDES;
 return Array.from({ length: S }, (_, k) => {
  if (bandColour) return bandColour;
  const up = Math.sin(2 * Math.PI * k / S);
  if (up > 0.99) return C.highlight;
  return up < -0.3 ? C.steelShade : C.steel;
 });
}

// The legs of a rail or box at arc lengths `at` along line (centre of the tube or deck): a thin square leg, a foot
// plate in the snow and a wooden skid, or only the skid where the rail has no legs (a snow-buried base).
function addRailLegs(g, terrain, line, at, look, C, bottomOf, withLegs) {
 const R = look.park.rail;
 const J = RAIL_LOOK;
 for (const t of at) {
  const { p, dir } = lineAt(line, t);
  const ground = terrain.height(p[0], p[1]);
  const along = Math.hypot(dir[0], dir[1]) > 1e-6 ? unit([dir[0], dir[1], 0]) : [1, 0, 0];
  const side = [-along[1], along[0], 0];
  const bottom = bottomOf(p);
  const base = R.base;
  const skidTop = ground + base.heightM - base.buriedM;
  const half = base.widthM / 2;
  const skidHeight = base.heightM / 2;
  const mid = [p[0], p[1], skidTop - skidHeight];
  addBeam(g, [mid[0] - along[0] * half, mid[1] - along[1] * half, mid[2]],
   [mid[0] + along[0] * half, mid[1] + along[1] * half, mid[2]], half, skidHeight, C.skid, side);
  if (!withLegs || bottom - skidTop < J.MIN_LEG_M) continue;
  const plate = look.park.rail.legs.footPlateM / 2;
  const plateZ = skidTop + J.FOOT_PLATE_HALF_M;
  addBeam(g, [p[0] - along[0] * plate, p[1] - along[1] * plate, plateZ],
   [p[0] + along[0] * plate, p[1] + along[1] * plate, plateZ], plate, J.FOOT_PLATE_HALF_M, C.legShade, side);
  const legHalf = R.legs.diameterM / 2;
  addBeam(g, [p[0], p[1], ground - J.LEG_SINK_M], [p[0], p[1], bottom], legHalf, legHalf, C.leg, side);
 }
}

// One rail: a tube through the feature's world points (z the top), tape at each leg, legs under it.
function addRailTube(g, terrain, r, look, C) {
 const R = look.park.rail;
 const J = RAIL_LOOK;
 const radius = Math.min(R.tube.diameterM.max, Math.max(R.tube.diameterM.min, r.width)) / 2;
 const line = lineOf(r.world, radius);
 const total = line.arc[line.arc.length - 1];
 const legs = legPositions(total, R.legs.everyM);
 const band = R.tube.tape.bandLengthM / 2;
 const cuts = new Set(line.arc);
 for (const t of legs) {
  for (const c of [t - band, t + band]) if (c > 0 && c < total) cuts.add(c);
 }
 const sections = Array.from(cuts).sort((a, b) => a - b);
 const taped = (t) => legs.some((l) => Math.abs(t - l) <= band + 1e-6);
 const ringAt = (t, towards, colours) => {
  const corner = line.arc.findIndex((v) => Math.abs(v - t) < 1e-6);
  const seg = lineAt(line, Math.min(total, Math.max(0, t + towards * 1e-4)));
  const tangent = corner >= 0 ? cornerTangent(line, corner) : seg.dir;
  return { ring: pushRing(g, lineAt(line, t).p, tangent, radius, mitre(tangent, seg.dir), colours), tangent };
 };
 for (let i = 0; i + 1 < sections.length; i++) {
  const mid = (sections[i] + sections[i + 1]) / 2;
  const colours = steelCorners(C, taped(mid) ? C.tape : null);
  const a = ringAt(sections[i], 1, colours);
  const b = ringAt(sections[i + 1], -1, colours);
  bridgeRings(g, a.ring, b.ring);
  if (i === 0) capRing(g, a.ring, line.points[0], a.tangent.map((x) => -x), C.steelShade);
  if (i + 2 === sections.length) capRing(g, b.ring, line.points[line.points.length - 1], b.tangent, C.steelShade);
 }
 addRailLegs(g, terrain, line, legs, look, C, (p) => p[2] - radius, r.legs);
 return { line, reach: radius + J.CULL_MARGIN_M };
}

// One box: a deck with edge strips and blue sides along the feature's world points (z the top), a darker end each
// side, and plinth blocks under it.
function addBox(g, terrain, r, look, C) {
 const B = look.park.box;
 const J = RAIL_LOOK;
 const hw = r.width / 2;
 const edge = B.top.edgeWidthM;
 const thick = B.top.thicknessM;
 const line = lineOf(r.world, 0);
 const n = line.points.length;
 const frames = line.points.map((p, i) => {
  const t = cornerTangent(line, i);
  const flat = Math.hypot(t[0], t[1]) > 1e-6 ? unit([t[0], t[1], 0]) : [1, 0, 0];
  const first = i > 0 ? unit(sub(p, line.points[i - 1])) : t;
  const flatFirst = unit([first[0], first[1], 0.0001]);
  return { p, side: [-flat[1], flat[0], 0], widen: mitre(flat, flatFirst), t };
 });
 const bodyBottom = (p) => (r.legs ? p[2] - thick - J.BOX_BODY_M : terrain.height(p[0], p[1]) - J.LEG_SINK_M);
 const at = (f, across, z) => [f.p[0] + f.side[0] * across * f.widen, f.p[1] + f.side[1] * across * f.widen, z];
 const panel = hw - B.side.insetM;
 const up = [0, 0, 1];
 for (let i = 0; i + 1 < n; i++) {
  const a = frames[i];
  const b = frames[i + 1];
  const strip = (x0, x1, za, zb, colour, hint) => quadOut(g, at(a, x0, za), at(a, x1, za), at(b, x1, zb), at(b, x0, zb),
   hint, colour);
  const za = a.p[2];
  const zb = b.p[2];
  strip(-hw, -(hw - edge), za, zb, C.boxEdge, up);
  strip(-(hw - edge), hw - edge, za, zb, C.boxTop, up);
  strip(hw - edge, hw, za, zb, C.boxEdge, up);
  for (const s of [-1, 1]) {
   const out = [s * a.side[0], s * a.side[1], 0];
   quadOut(g, at(a, s * hw, za), at(a, s * hw, za - thick), at(b, s * hw, zb - thick), at(b, s * hw, zb), out,
    C.boxTop);
   quadOut(g, at(a, s * panel, za - thick), at(a, s * panel, bodyBottom(a.p)), at(b, s * panel, bodyBottom(b.p)),
    at(b, s * panel, zb - thick), out, C.boxSide);
  }
 }
 for (const [f, dir] of [[frames[0], -1], [frames[n - 1], 1]]) {
  const hint = f.t.map((x) => x * dir);
  quadOut(g, at(f, -hw, f.p[2]), at(f, hw, f.p[2]), at(f, hw, bodyBottom(f.p)), at(f, -hw, bodyBottom(f.p)), hint,
   C.boxEnd);
 }
 if (r.legs) {
  const total = line.arc[n - 1];
  for (const t of legPositions(total, B.legs.everyM)) {
   const { p, dir } = lineAt(line, t);
   const flat = Math.hypot(dir[0], dir[1]) > 1e-6 ? unit([dir[0], dir[1], 0]) : [1, 0, 0];
   const ground = terrain.height(p[0], p[1]);
   const bottom = Math.min(ground, p[2] - thick - J.BOX_BODY_M) - J.LEG_SINK_M;
   addBeam(g, [p[0], p[1], bottom], [p[0], p[1], p[2] - thick - J.BOX_BODY_M], B.legs.widthM / 2, B.legs.widthM / 2,
    C.plinth, [-flat[1], flat[0], 0]);
  }
 }
 return { line, reach: hw + J.CULL_MARGIN_M };
}

/**
 * Adds one resolved rail or box (ParkRail, core/contracts.js: world points, z the top of the tube or deck) to g
 * (mesh-build.js) as a feature of the given kind. look: the Look; C: railLook(look). Allocates (boot only).
 */
export function addParkRail(g, terrain, r, look, C, kind) {
 const start = beginFeature(g);
 const built = r.profile === 'box' ? addBox(g, terrain, r, look, C) : addRailTube(g, terrain, r, look, C);
 const xs = built.line.points.map((p) => p[0]);
 const ys = built.line.points.map((p) => p[1]);
 const x0 = Math.min(...xs);
 const x1 = Math.max(...xs);
 const y0 = Math.min(...ys);
 const y1 = Math.max(...ys);
 endFeature(g, start, (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + built.reach, kind);
}
