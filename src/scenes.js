// Named scenes: fixed, deterministic game states (rig, place on the course, speed, input, a pose) that agents and the
// screenshot tool open with Gresca.scene(name) or ?scene=<name>. Data first; applyScene() is the one interpreter.
// Units: metres (m), seconds (s), m/s, radians (rad). Positions are course coordinates (s along, d across), never
// grid axes, so every scene works at any map placement (docs/adr/0005-enu-frame.md).

const DT = 1 / 120;       // s per sim step while a scene runs up (the loop's own step)
const SETTLE_DT = 1 / 30; // s per drawn frame while the pose settles
const SETTLE_FRAMES = 12; // frames drawn after the run-up, so the rider animation reaches its pose (0.4 s)

// The practice stretch of piste, empty of features (grid y 460..740, s about 470 to 760, AGENTS.md "Do not break"), and the first small kicker.
const PRACTICE_S = 540; // m
const SMALL_KICKER = 3; // index into course.kickers (a small one)
// m along and across the test slope: in the trees right of the practice stretch, with a tree about 5.7 m in front of
// the classic camera (A), on its line of sight to the rider
const TREE_S = 632;
const TREE_D = 47;
const BIG_KICKER = 0;   // index into the big kickers (course.kickers filtered by big)
// The play mountain's park (world/park/play-park.js, ADR 0012): the features a scene rides, picked by kind and shape
// from course.features (the first match), never by index, so a layout change cannot silently move a scene.
const PARK_PICKS = Object.freeze({
 mJump: Object.freeze({ list: 'jumps', match: (j) => j.size === 'm' }),                      // the first M jump
 // the down-flat-down rail
 kinkRail: Object.freeze({ list: 'rails', match: (r) => r.profile === 'rail' && r.points.length === 4 }),
 // one straight box
 flatBox: Object.freeze({ list: 'rails', match: (r) => r.profile === 'box' && r.points.length === 2 }),
});
const KINK_FIRST_M = 4.5; // m along the kinked rail in plan: past its first segment (about 4.2 m), on the flat second
// A deep patch of loose snow on the test slope, off the piste (terrain.powder about 0.48 m, a 23 degree slope): ridden
// at 5 m/s for 0.8 s the rider has bogged down to about 0.4 m of sink (RiderState.sink).
const POWDER_SPOT = Object.freeze({ s: 665, d: 80 }); // m
const PARK_LAND_M = 0.1;  // m above a park rail's top a scene drops the rider from, so it lands on (sim/grind.js)

/**
 * Every scene: {note, rig 'board' | 'ski', at, speed (m/s along the piste), turn (rad the board is turned from the
 * direction of travel; PI rides switch), run: [{input, seconds, untilZ (m: stop early once this high), atPeak (stop only when also falling)}]}.
 * at is {s, d} or {kicker: index, back: m before the lip} or {rail: index, t: m along it} or {bigKicker, back}, all on
 * the test slope; or, on the play mountain (map 'play'), a park feature (course.features, ADR 0012) named in PARK_PICKS
 * by its world points: {feature, t: m along a rail in plan} or {feature, back: m before a jump's lip}.
 * map: 'test' or 'play', the map the scene is authored on (sceneMap()).
 * Inputs merge from step to step (a key stays held until a later step sets it to 0), and the input of the last run
 * step stays held while the scene is paused (a held brake shows the brake pose).
 */
export const SCENES = Object.freeze({
 'ride-board': scene('board', { s: PRACTICE_S, d: 0 }, 12, 0, [step({ right: 1 }, 0.8), step({}, 0.3)],
  'Snowboard carving right on the empty practice stretch.'),
 'ride-ski': scene('ski', { s: PRACTICE_S, d: 0 }, 12, 0, [step({ left: 1 }, 0.8), step({}, 0.3)],
  'Skis carving left on the empty practice stretch.'),
 'carve-board': scene('board', { s: PRACTICE_S, d: 0 }, 14, 0,
  [step({ left: 1, right: 0 }, 0.5), step({ left: 0, right: 1 }, 0.7)],
  'Snowboard mid-carve: one turn left linked into a right turn, the edge held (lean and edge screenshots).'),
 'carve-ski': scene('ski', { s: PRACTICE_S, d: 0 }, 14, 0,
  [step({ left: 0, right: 1 }, 0.5), step({ left: 1, right: 0 }, 0.7)],
  'Skis mid-carve: one turn right linked into a left turn, the edge held (lean and edge screenshots).'),
 'brake': scene('board', { s: PRACTICE_S, d: 0 }, 14, 0, [step({ brake: 1 }, 0.4)],
  'Brake held, still sliding at about 8 m/s: the skid and brake pose.'),
 'switch-ski-left': scene('ski', { s: PRACTICE_S, d: 0 }, 10, Math.PI, [step({ left: 1 }, 0.6), step({}, 0.2)],
  'Skis ridden switch (tail first), turning left.'),
 'switch-ski-right': scene('ski', { s: PRACTICE_S, d: 0 }, 10, Math.PI, [step({ right: 1 }, 0.6), step({}, 0.2)],
  'Skis ridden switch (tail first), turning right.'),
 'kicker-air': scene('board', { kicker: SMALL_KICKER, back: 14 }, 15, 0, [airStep(1.0, false)],
  'Just off a small kicker, rising.'),
 'flip': scene('board', { bigKicker: BIG_KICKER, back: 18 }, 20, 0, [airStep(2.0, true)],
  'High air off a big kicker, at the top. Flips do not exist yet (S2, F3): this is where one would start.'),
 'grind': scene('board', { rail: 0, t: 0.3 }, 12, 0, [step({}, 0.3)],
  'Sliding a rail.'),
 'grind-boardslide': scene('board', { rail: 0, t: 0.3 }, 12, Math.PI / 2, [step({}, 0.3)],
  'Sliding a rail across it, from its left side: a boardslide (skis: the same, skis across the rail).'),
 'grind-lipslide': scene('board', { rail: 0, t: 0.3 }, 12, -Math.PI / 2, [step({}, 0.3)],
  'Sliding a rail across it, from its right side: a lipslide (skis: the same, skis across the rail).'),
 'powder-deep': scene('board', POWDER_SPOT, 5, 0, [step({}, 0.8)],
  'Snowboard riding straight in deep powder, bogged down: sunk to about knee height (the deep powder pose).'),
 'powder-deep-ski': scene('ski', POWDER_SPOT, 5, 0, [step({}, 0.8)],
  'Skis riding straight in deep powder, bogged down: sunk to about knee height (the deep powder pose).'),
 'behind-tree': scene('board', { s: TREE_S, d: TREE_D }, 4, 0, [step({}, 0.1)],
  'Riding slowly in the trees right of the practice stretch, a tree between the camera and the rider (G6: on the' +
  ' GPU the tree hides the rider).'),
 'park-jump-m': parkScene('board', { feature: 'mJump', back: 12 }, 17, [step({}, 0.2)],
  'Play mountain park: riding at an M jump at its design speed, about 9 m before the lip.'),
 'park-rail-kink': parkScene('board', { feature: 'kinkRail', t: 1 }, 8, [step({}, 0.3)],
  'Play mountain park: grinding the down-flat-down rail, toward its first kink.'),
 'park-rail-second-seg': parkScene('board', { feature: 'kinkRail', t: KINK_FIRST_M }, 8, [step({}, 0.3)],
  'Play mountain park: grinding the down-flat-down rail, past its first kink, on its flat middle.'),
 'park-box': parkScene('board', { feature: 'flatBox', t: 2 }, 8, [step({}, 0.3)],
  'Play mountain park: sliding the flat box.'),
});

/** The map ('test' or 'play') a scene is authored on: what ?scene=<name> builds. 'test' for an unknown name. */
export function sceneMap(name) {
 return Object.hasOwn(SCENES, name) ? SCENES[name].map : 'test';
}

function step(input, seconds, untilZ, atPeak = false) {
 return Object.freeze({ input: Object.freeze(input), seconds, untilZ, atPeak });
}

// A run-up of at most 3 s that stops once the rider is minZ (m) high: on the way up, or at the top of the arc.
function airStep(minZ, atPeak) {
 return step({}, 3, minZ, atPeak);
}

function scene(rig, at, speed, turn, run, note, map = 'test') {
 return Object.freeze({ note, rig, map, at: Object.freeze(at), speed, turn, run: Object.freeze(run) });
}

// A scene on the play mountain's park, ridden straight along the feature.
function parkScene(rig, at, speed, run, note) {
 return scene(rig, at, speed, 0, run, note, 'play');
}

// The place {x, y (world m), z (m above the snow), heading (rad)} on park feature at.feature (resolveAt): t m along a
// rail's world line in plan, a little above its top; or back m before a jump's lip, in line with its takeoff.
function resolveFeature(at, course, terrain, out) {
 const pick = PARK_PICKS[at.feature];
 const isRail = pick.list === 'rails';
 const feature = course.features[pick.list].find(pick.match);
 if (!feature) throw new Error('Gresca.scene: no park ' + at.feature + ' (the play mountain has one)');
 if (isRail) return alongRail(feature.world, at.t, terrain, out);
 const start = feature.world[0];
 const lip = feature.world[1];
 out.heading = Math.atan2(lip.y - start.y, lip.x - start.x);
 out.x = lip.x - Math.cos(out.heading) * at.back;
 out.y = lip.y - Math.sin(out.heading) * at.back;
 return out;
}

// The point t m along a rail's world points in plan (clamped to its last segment), PARK_LAND_M above its top.
function alongRail(points, t, terrain, out) {
 let left = t;
 let i = 0;
 for (; i < points.length - 2; i++) {
  const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  if (left <= len) break;
  left -= len;
 }
 const a = points[i];
 const b = points[i + 1];
 const f = left / Math.hypot(b.x - a.x, b.y - a.y);
 out.x = a.x + (b.x - a.x) * f;
 out.y = a.y + (b.y - a.y) * f;
 out.z = a.z + (b.z - a.z) * f - terrain.height(out.x, out.y) + PARK_LAND_M;
 out.heading = Math.atan2(b.y - a.y, b.x - a.x);
 return out;
}

// The world position, height above the snow (m) and the direction of travel (rad) a scene's `at` names. course: the
// Course; terrain: the Terrain (a park rail's top is an altitude).
function resolveAt(at, course, terrain) {
 const out = { x: 0, y: 0, z: 0, heading: 0 };
 if ('feature' in at) return resolveFeature(at, course, terrain, out);
 if ('rail' in at) {
  const rail = course.rails[at.rail];
  out.x = rail.x0 + rail.dx * at.t;
  out.y = rail.y0 + rail.dy * at.t;
  out.heading = Math.atan2(rail.dy, rail.dx);
  return out;
 }
 let s = at.s;
 let d = at.d || 0;
 if ('kicker' in at || 'bigKicker' in at) {
  const kickers = 'kicker' in at ? course.kickers : course.kickers.filter((k) => k.big);
  const k = kickers['kicker' in at ? at.kicker : at.bigKicker];
  s = k.s - at.back;
  d = k.d;
 }
 course.point(s, d, out);
 const tangent = course.project(out.x, out.y, { s: 0, d: 0, tx: 0, ty: 1 });
 out.heading = Math.atan2(tangent.ty, tangent.tx);
 return out;
}

// Runs one step of a scene's run-up through the façade: holds the input for seconds, or until airborne past minZ.
function runStep(api, st) {
 api.input(st.input);
 const n = Math.round(st.seconds / DT);
 for (let i = 0; i < n; i++) {
  api.sim(DT, DT);
  const s = api.state();
  if (st.untilZ !== undefined && s.z >= st.untilZ && (!st.atPeak || s.vz <= 0)) break;
 }
}

/**
 * Puts the game in the named scene and pauses it (phase 'ready': the loop draws but does not step). api: the façade's
 * {place, set, input, sim(sec, dt), state, frame(dt), course, terrain}. Throws on an unknown name, or a park scene
 * on a map without that feature. Returns the scene's note.
 */
export function applyScene(name, api) {
 if (!Object.hasOwn(SCENES, name)) {
  throw new Error('Gresca.scene: unknown scene ' + name + ' (known: ' + Object.keys(SCENES).join(', ') + ')');
 }
 const sc = SCENES[name];
 const at = resolveAt(sc.at, api.course, api.terrain);
 const travel = at.heading;
 api.place({
  x: at.x,
  y: at.y,
  z: at.z,
  vx: Math.cos(travel) * sc.speed,
  vy: Math.sin(travel) * sc.speed,
  heading: travel + sc.turn,
 });
 api.set({ rig: sc.rig });
 for (const st of sc.run) runStep(api, st);
 for (let i = 0; i < SETTLE_FRAMES; i++) api.frame(SETTLE_DT);
 api.set({ phase: 'ready' });
 return sc.note;
}
