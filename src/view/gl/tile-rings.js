// The GPU terrain's rings of tiles (ADR 0015, G7b): which tiles of each level sit in which slot of the ring textures
// around the camera, and which to bake next. Pure: the GL upload is a function passed in, so Node drives it. A ring is
// 4 x 4 tiles a level, addressed toroidally (tile (ti, tj) lives in slot (ti mod 4, tj mod 4)), so a ring move bakes
// only the new row or column. Tiles the shader may read now (within RING_SAFE_TEXELS of the camera) are baked at once;
// the rest, a phase at a time, at most BAKE_PHASES_PER_FRAME phases a frame (about 1 ms each in Node on El Tarter).
import { createHeightTiles, TILE_LEVELS, TILE_TEXELS, RING_TILES, tileSizeM, levelSpacingM }
 from '../../world/height-tiles.js';
import { createTileBaker, tilePhases } from './tile-bake.js';

/**
 * Texels of a level, from the camera along either grid axis, that the shader may read at that level (tile-glsl.js):
 * past the clipmap level's 64 texels, its 8 m snap, the slopes' and relief's neighbours (6), and less than the 96
 * the ring always holds, so the ring may lag a frame or two behind a moving camera.
 */
export const RING_SAFE_TEXELS = 80;
/** Bake phases run a frame for tiles not yet needed (each about 1 ms in Node; ADR 0015 asks under ~2 ms a frame). */
export const BAKE_PHASES_PER_FRAME = 2;
/** Texels of its level a missing tile may be from being needed before a frame bakes twice as many phases. */
export const URGENT_TEXELS = 8;

const SLOTS = RING_TILES * RING_TILES;
const EMPTY = -1;
const keyOf = (ti, tj) => ti * 65536 + tj;
const slotOf = (ti, tj) => (ti % RING_TILES) + RING_TILES * (tj % RING_TILES);

/**
 * The rings of a loaded world ({terrain, frame (the map's MapFrame), course, treeArr, sun (unit vector toward the sun
 * on the grid)}). Returns {update(x, y, upload) (bakes what the camera at world (x, y) m needs: upload(level, ti, tj,
 * slotI, slotJ, out) is called with each finished tile, out as tile-bake.js; returns the tiles uploaded), invalidate()
 * (every slot empty: after a lost context), resident(level, ti, tj) -> boolean, side (texels of a ring texture's
 * side), out (the baker's scratch, tile-bake.js), texelMax(level) -> {u, v} (the last texel of the level on the
 * map), cpuBytes, stats {now, spread} (tiles baked whole in one frame, and over several, since the start)}.
 */
export function createTileRings({ terrain, frame, course, treeArr, sun }) {
 const tiles = createHeightTiles({ terrain, frame });
 const baker = createTileBaker({ terrain, frame, course, treeArr, sun });
 const slots = Array.from({ length: TILE_LEVELS }, () => new Int32Array(SLOTS).fill(EMPTY));
 const ring = { ti0: 0, ti1: 0, tj0: 0, tj1: 0, count: 0 };
 const grid = { u: 0, v: 0 };
 const job = { level: -1, ti: 0, tj: 0, phase: 0 };
 const next = { level: -1, ti: 0, tj: 0, slack: 0 }; // slack: m the camera can move before it needs the tile
 const stats = { now: 0, spread: 0 }; // tiles baked whole in one frame (needed at once), and spread over frames
 const seen = { job: false }; // the job in progress is still a missing tile of its ring
 const across0 = tiles.tilesAcross(0);
 const side = Math.min(RING_TILES, Math.max(across0.nu, across0.nv)) * TILE_TEXELS;

 const resident = (level, ti, tj) => slots[level][slotOf(ti, tj)] === keyOf(ti, tj);

 // Runs the job's next phase; once its last is done, uploads the tile and marks its slot. Returns true when done.
 function step(upload) {
  baker.phase(job.level, job.ti, job.tj, job.phase);
  job.phase++;
  if (job.phase < tilePhases(job.level)) return false;
  upload(job.level, job.ti, job.tj, (job.ti % RING_TILES) * TILE_TEXELS, (job.tj % RING_TILES) * TILE_TEXELS,
   baker.out);
  slots[job.level][slotOf(job.ti, job.tj)] = keyOf(job.ti, job.tj);
  job.level = -1;
  return true;
 }

 function start(level, ti, tj) {
  job.level = level;
  job.ti = ti;
  job.tj = tj;
  job.phase = 0;
 }

 // Bakes, now and whole, every missing tile of level L within RING_SAFE_TEXELS of the camera; notes the nearest
 // other missing tile the camera will need soonest in `next`, and whether the job in progress is still wanted
 // (seen.job).
 // Returns the tiles uploaded.
 function bakeNeeded(level, upload) {
  const size = tileSizeM(level);
  const safe = RING_SAFE_TEXELS * levelSpacingM(level);
  let done = 0;
  for (let tj = ring.tj0; tj <= ring.tj1; tj++) {
   for (let ti = ring.ti0; ti <= ring.ti1; ti++) {
    if (resident(level, ti, tj)) continue;
    const far = Math.max(Math.abs((ti + 0.5) * size - grid.u), Math.abs((tj + 0.5) * size - grid.v)) - size / 2;
    if (far > safe) {
     if (job.level === level && job.ti === ti && job.tj === tj) seen.job = true;
     if (next.level < 0 || far - safe < next.slack) { // the tile the camera will need soonest
      next.level = level;
      next.ti = ti;
      next.tj = tj;
      next.slack = far - safe;
     }
     continue;
    }
    if (!(job.level === level && job.ti === ti && job.tj === tj)) start(level, ti, tj); // drops a job in progress
    while (!step(upload)) { /* every phase now: the shader reads this tile this frame */ }
    stats.now++;
    done++;
   }
  }
  return done;
 }

 function update(x, y, upload) {
  frame.toGrid(x, y, grid);
  next.level = -1;
  seen.job = false;
  let done = 0;
  for (let level = 0; level < TILE_LEVELS; level++) {
   tiles.ringTiles(level, x, y, ring);
   if (ring.count > 0) done += bakeNeeded(level, upload);
  }
  if (!seen.job) { // no job, or one the camera has left behind: the missing tile needed soonest next
   job.level = -1;
   if (next.level >= 0) start(next.level, next.ti, next.tj);
  }
  const urgent = next.level >= 0 && next.slack < URGENT_TEXELS * levelSpacingM(next.level);
  const phases = urgent ? 2 * BAKE_PHASES_PER_FRAME : BAKE_PHASES_PER_FRAME; // a fast camera: catch up, not stall
  for (let n = 0; n < phases && job.level >= 0; n++) {
   if (step(upload)) {
    stats.spread++;
    done++;
   }
  }
  return done;
 }

 function invalidate() {
  for (const s of slots) s.fill(EMPTY);
  job.level = -1;
 }

 function texelMax(level) {
  const { nu, nv } = tiles.tilesAcross(level);
  return { u: nu * TILE_TEXELS - 1, v: nv * TILE_TEXELS - 1 };
 }

 return { update, invalidate, resident, side, texelMax, out: baker.out, cpuBytes: baker.cpuBytes, stats };
}
