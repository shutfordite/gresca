// AnimInput (core/contracts.js): what the rider animation needs from the sim, built from RiderState and the course.
import { GRIND } from './tuning.js';

const MOVING_SPEED = 0.5;   // m/s, slower than this the direction of travel is the board heading
const APPROACH_SPEED = 4;   // m/s, slower riders don't crouch for a kicker
const APPROACH_M = 14;      // m before a kicker lip (along s) the rider crouches

/** A new AnimInput (core/contracts.js), all false or 0: the out object for animInput(). */
export function createAnimInput() {
 return {
  wiped: false,
  grinding: false,
  braking: false,
  approach: false,
  speed: 0,
  travelDir: 0,
  facing: 0,
  riderSide: 1,
  impact: 0,
  landings: 0,
  edge: 0,
  skid: 0,
  flipRot: 0,
  sink: 0,
  grindStyle: '5050',
  grindLean: 0,
  grindBalance: 0,
  preload: 0,
  where: { s: 0, d: 0, tx: 0, ty: 1 }, // scratch: the rider projected on the course
 };
}

// Lined up with a kicker (s, d: m on the course) or a park jump (x, y: world m) and within APPROACH_M before its lip.
function isApproaching(course, s, d, x, y) {
 for (const k of course.kickers) {
  if (Math.abs(d - k.d) < k.halfWidth && s >= k.s - APPROACH_M && s < k.s) return true;
 }
 for (const j of course.features.jumps) {
  if (isBeforeLip(j, x, y)) return true;
 }
 return false;
}

// True when (x, y) is within APPROACH_M before the park jump's lip along its takeoff line, inside its takeoff width.
// (A zero-length line gives NaN, which is never before it.) The line runs from the world point 0 (the takeoff's
// start) to point 1 (the lip).
function isBeforeLip(jump, x, y) {
 const [start, lip] = jump.world;
 const len = Math.hypot(lip.x - start.x, lip.y - start.y);
 const ux = (lip.x - start.x) / len;
 const uy = (lip.y - start.y) / len;
 const rx = x - lip.x;
 const ry = y - lip.y;
 const along = rx * ux + ry * uy; // m, negative before the lip
 const across = rx * uy - ry * ux; // m
 return along >= -APPROACH_M && along < 0 && Math.abs(across) < jump.takeoff.width / 2;
}

// -1..1, + leans left: sim/grind.js keeps the lean (rad), which follows the steer up to GRIND.MAX_LEAN.
function grindLeanOf(grind) {
 const lean = grind.lean / GRIND.MAX_LEAN;
 return Math.max(-1, Math.min(1, lean));
}

/**
 * Fills out (from createAnimInput()) from rider (RiderState), session (rig, stance) and course (Course). Reads only;
 * returns out. Positions are the sim's (the view adds the drawn pose and its own smoothing).
 */
export function animInput(rider, session, course, out) {
 const speed = Math.hypot(rider.vx, rider.vy);
 const isGoofyBoard = session.rig === 'board' && session.stance === 'goofy';
 out.wiped = rider.crashTimer > 0;
 out.grinding = !!rider.grind;
 out.braking = rider.isBraking;
 out.speed = speed;
 out.travelDir = speed > MOVING_SPEED ? Math.atan2(rider.vy, rider.vx) : rider.heading;
 // the spec mirrors a goofy snowboarder in z, so the rider faces the other end of the board (- PI: the mirror of the
 // grid's + PI, docs/adr/0005-enu-frame.md, so the default placement keeps its numbers bit for bit)
 out.facing = rider.heading - (isGoofyBoard ? Math.PI : 0);
 out.riderSide = Math.cos(out.facing - out.travelDir) >= 0 ? 1 : -1;
 out.impact = rider.landingSpeed;
 out.landings = rider.landings;
 out.edge = rider.edge;
 out.skid = rider.skid;
 out.flipRot = rider.flipRot;
 out.sink = rider.sink;
 out.grindStyle = rider.grind ? rider.grind.style : '5050';
 out.grindLean = rider.grind ? grindLeanOf(rider.grind) : 0;
 out.grindBalance = rider.grind ? rider.grind.balance : 0;
 out.preload = session.preload; // the ollie's crouch, 0..1
 const p = course.project(rider.x, rider.y, out.where);
 // the view adds "on the snow"
 out.approach = speed > APPROACH_SPEED && isApproaching(course, p.s, p.d, rider.x, rider.y);
 return out;
}
