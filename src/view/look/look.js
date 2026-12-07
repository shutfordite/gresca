// The Look: the one seam through which the view gets colours, tones, sky, fog, sprite styles, camera framing, UI
// tokens and the rider projection (docs/adr/0007-look-interface.md). The interface, its validator and CSS helpers.

/**
 * @typedef {object} Look
 * @property {string} version  which look and spec version built it, e.g. 'hanga-1.4.0'
 * @property {readonly string[]} roles  every colour role colour() knows
 * @property {(role: string) => string} colour  a role's CSS colour; throws on an unknown role
 * @property {(lit: number, groomed: number, stripeWave: number, rock: number, out: number[], cavity?: number,
 *  grain?: number) => number[]} terrainTone  the colour map's snow tone (until D2): lit 0..1 (sun), groomed 0..1
 *  (piste), stripeWave -1..1 (the corduroy wave at this texel), rock 0..1 (how much bare rock), cavity -1..1 (ridge
 *  to hollow, default 0), grain -1..1 (the snow's texture at this texel, default 0); fills out [r, g, b] (0..255,
 *  unrounded) and returns it
 * @property {{id: string, specId: string, sunFrom: 'spec' | 'course' | 'default'}} map  the loaded map's id, the key of
 *   the art spec's maps entry the look read, and where the sun came from (spec entry, course file, or the default map)
 * @property {{stops: ReadonlyArray<readonly [number, string]>, sun: LookSun}} sky  gradient stops from the top of the
 *  screen (0) to the horizon (1), CSS colours; and the sun disc
 * @property {{rgb: readonly number[], amount: (dM: number, farM: number) => number}} fog  fog colour (0..255) and how
 *  much fog (0..1) at dM m from the camera when the render ends at farM m
 * @property {LookSprites} sprites  colours of the billboards drawn on the 3D view
 * @property {LookPark} park  the park's look (spec v1.6): jump snow, dye lines, rail and box parts, piste pole sizes
 * @property {{lookAheadM: number, riderMarginDeg: number,
 *  partialPitchDeg: (levelDeg: number, fullDeg: number) => number}} camera  framing: the slope-follow aim point (m
 *  ahead of the rider), the rider's margin inside the bottom of the frame (deg), and the partly followed pitch (deg,
 *  negative looks down) between the level-ground and full-slope pitches
 * @property {Readonly<Record<string, string>>} ui  CSS custom properties ('--name': value) for styles/*.css
 * @property {LookRider} rider  the rider: what S3 hands S4
 */

/**
 * @typedef {object} LookPark
 * @property {Record<'takeoff' | 'table' | 'landing' | 'sidewall', {lit: string, mid: string, shade: string}>} jumps
 *  the snow surfaces of a jump: a lit / mid / shade colour each (CSS colours)
 * @property {Record<'lip' | 'knuckle', {colour: string, shade: string, halo: string, haloWidthM: number,
 *  widthByClassM: Record<'S' | 'M' | 'L' | 'XL', number>}>} dye  the dyed lines: colour, its shade, the paper halo
 *  and its width (m), and the line's width (m) by jump class (S is XS and S, XL is the mega ramp)
 * @property {object} rail  tube {colour, shade, highlight, diameterM {min, standard, max}, tape {colour, bandLengthM}},
 *  legs {colour, shade, everyM, diameterM, footPlateM}, base {colour, shade, widthM, heightM, buriedM}; lengths in m
 * @property {object} box  widthM {min, standard, max}, top {colour, edge, thicknessM, edgeWidthM}, side {colour,
 *  shade, end, insetM}, legs {colour, shade, everyM, widthM}, base {colour, shade, widthM, heightM, buriedM}; m
 * @property {{heightM: number, topM: number, halfWidthM: number}} pistePole  a piste pole's size, m (its colours
 *  are sprites.pistePole)
 */

/**
 * @typedef {object} LookSun
 * @property {string} colour  CSS colour of the disc
 * @property {number} radiusFracOfWidth  disc radius as a fraction of the screen width
 * @property {number} aboveHorizonFrac  disc centre above the horizon line, as a fraction of the screen height
 * @property {number} azimuthDeg  compass degrees of the map's sun, before the map frame turns it
 * @property {number} [elevationDeg]  optional: degrees of the map's sun above the horizon (the GPU terrain's light)
 */

/**
 * @typedef {object} LookSprites
 * @property {{colour: string, rgb: readonly number[]}} tree  crown colour (rgb 0..255 for the fog mix)
 * @property {{kicker: string, bigKicker: string}} flag  pennants beside small and big kickers
 * @property {{colour: string}} pole  flag poles and rail posts
 * @property {{colour: string}} rail  rail bars and their flags
 * @property {{colour: string}} box  box bars and their flags
 * @property {{pad: string, lip: string, bigLip: string}} kickerRamp  the GPU kicker's ramp surface and its lip bar
 * @property {{rgb: readonly number[], maxAlpha: number}} spray  snow puffs: colour (0..255) and opacity when new
 * @property {{green: string, blue: string, red: string, black: string, yellow: string, rightTop: string}} pistePole
 *  a real map's edge poles: one colour per difficulty, and the orange top of the right-hand ones
 */

/**
 * @typedef {object} LookRider
 * @property {{ski: readonly string[], board: readonly string[]}} poses  the named poses of each rig
 * @property {(rig: string, pose: string | object, view: RiderView) => object[]} project  the draw list (metres, +y
 *  up, colours as roles for colour()) of rig 'ski' | 'board' in a named pose or a live animation state (made by
 *  RiderAnim.create(rig)), seen from view. Allocates the list.
 * @property {number} keylineM  outline width, m (drawn never under 1 px)
 * @property {number} meanSlopeDeg  deg, the map's mean gradient the animation's crouch is measured from
 * @property {string} stanceStorageKey  the storage key of the snowboard stance
 */

/**
 * @typedef {object} RiderView
 * @property {number} yawDeg  deg, + with the rider turned to the right of the camera's view (clockwise)
 * @property {number | null} pitchDeg  deg the camera looks down on the rider; null for the look's default
 * @property {string} stance  'regular' | 'goofy'
 */

const RIGS = Object.freeze(['ski', 'board']);
const SPRITES = Object.freeze({
 tree: ['colour'], flag: ['kicker', 'bigKicker'], pole: ['colour'], rail: ['colour'], box: ['colour'], spray: [],
 kickerRamp: ['pad', 'lip', 'bigLip'],
 pistePole: ['green', 'blue', 'red', 'black', 'yellow', 'rightTop'], // real maps' edge poles (piste-poles.js)
});
// #rgb, #rrggbb, or rgb()/rgba() with numbers: the colour forms the game's canvas and CSS code uses.
const COLOUR_RE = /^(?:#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|rgba?\((?:\s*[\d.]+\s*,){2}\s*[\d.]+\s*(?:,\s*[\d.]+\s*)?\))$/;

/** True if s is a CSS colour in one of the forms the game uses (#rgb, #rrggbb, rgb(), rgba()). */
export const isColour = (s) => typeof s === 'string' && COLOUR_RE.test(s);

/** 'rgb(r,g,b)' for canvas fillStyle; r, g, b 0..255 as given (callers round). Allocates the string. */
export const cssRgb = (r, g, b) => 'rgb(' + r + ',' + g + ',' + b + ')';

/** 'rgba(r,g,b,a)' with a (0..1) to 2 decimals, for canvas fillStyle. rgb: 0..255. Allocates the string. */
export const cssRgba = (rgb, a) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(2) + ')';

/** [r, g, b] (0..255) of a '#rrggbb' or '#rgb' colour. Throws on any other form. */
export function hexRgb(hex) {
 if (!/^#(?:[0-9a-fA-F]{3}){1,2}$/.test(hex)) throw new Error('hexRgb: not a hex colour: ' + hex);
 const h = hex.length === 4 ? hex.replace(/[0-9a-fA-F]/g, (c) => c + c) : hex;
 return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// Throws "Look: <path> <problem>" unless ok.
function check(ok, path, problem) {
 if (!ok) throw new Error('Look: ' + path + ' ' + problem);
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isFn = (v) => typeof v === 'function';
const isRgb = (v) => Array.isArray(v) && v.length === 3 && v.every((c) => isNum(c) && c >= 0 && c <= 255);

function checkColours(look) {
 check(Array.isArray(look.roles) && look.roles.length > 0, 'roles', 'must list the colour roles');
 check(isFn(look.colour), 'colour', 'must be a function');
 for (const r of look.roles) check(isColour(look.colour(r)), 'colour(\'' + r + '\')', 'is not a colour');
 check(isFn(look.terrainTone), 'terrainTone', 'must be a function');
 const out = look.terrainTone(0.5, 0.5, 0, 0.5, [0, 0, 0]);
 check(isRgb(out), 'terrainTone()', 'must fill out with [r, g, b] in 0..255');
}

function checkSkyAndFog(look) {
 const sky = look.sky || {};
 check(Array.isArray(sky.stops) && sky.stops.length > 1, 'sky.stops', 'needs two or more stops');
 sky.stops.forEach((s, i) => check(isNum(s[0]) && s[0] >= 0 && s[0] <= 1 && isColour(s[1]), 'sky.stops[' + i + ']',
  'must be [0..1, colour]'));
 const sun = sky.sun || {};
 check(isColour(sun.colour), 'sky.sun.colour', 'is not a colour');
 for (const k of ['radiusFracOfWidth', 'aboveHorizonFrac', 'azimuthDeg']) check(isNum(sun[k]), 'sky.sun.' + k, 'NaN');
 check(sun.elevationDeg === undefined || (isNum(sun.elevationDeg) && sun.elevationDeg > 0 && sun.elevationDeg < 90),
  'sky.sun.elevationDeg', 'must be 0..90 when given');
 const fog = look.fog || {};
 check(isRgb(fog.rgb), 'fog.rgb', 'must be [r, g, b] in 0..255');
 check(isFn(fog.amount), 'fog.amount', 'must be a function');
}

function checkSprites(look) {
 const sp = look.sprites || {};
 for (const [name, keys] of Object.entries(SPRITES)) {
  check(sp[name] && typeof sp[name] === 'object', 'sprites.' + name, 'is missing');
  for (const k of keys) check(isColour(sp[name][k]), 'sprites.' + name + '.' + k, 'is not a colour');
 }
 check(isRgb(sp.tree.rgb), 'sprites.tree.rgb', 'must be [r, g, b] in 0..255');
 check(isRgb(sp.spray.rgb), 'sprites.spray.rgb', 'must be [r, g, b] in 0..255');
 check(isNum(sp.spray.maxAlpha) && sp.spray.maxAlpha >= 0 && sp.spray.maxAlpha <= 1, 'sprites.spray.maxAlpha',
  'must be 0..1');
}

const JUMP_SURFACES = Object.freeze(['takeoff', 'table', 'landing', 'sidewall']);

function checkPark(look) {
 const park = look.park || {};
 for (const surface of JUMP_SURFACES) {
  for (const tone of ['lit', 'mid', 'shade']) {
   check(isColour((park.jumps || {})[surface]?.[tone]), 'park.jumps.' + surface + '.' + tone, 'is not a colour');
  }
 }
 for (const line of ['lip', 'knuckle']) {
  const dye = (park.dye || {})[line] || {};
  for (const key of ['colour', 'shade', 'halo']) {
   check(isColour(dye[key]), 'park.dye.' + line + '.' + key, 'is not a colour');
  }
  for (const size of ['S', 'M', 'L', 'XL']) {
   check(isNum(dye.widthByClassM?.[size]) && dye.widthByClassM[size] > 0, 'park.dye.' + line + '.widthByClassM.' + size,
    'must be > 0');
  }
 }
 const tube = park.rail?.tube || {};
 for (const key of ['colour', 'shade', 'highlight']) {
  check(isColour(tube[key]), 'park.rail.tube.' + key, 'is not a colour');
 }
 check(isColour(tube.tape?.colour), 'park.rail.tube.tape.colour', 'is not a colour');
 check(isNum(tube.diameterM?.standard) && tube.diameterM.standard > 0, 'park.rail.tube.diameterM', 'must be > 0');
 for (const part of [park.rail?.legs, park.rail?.base, park.box?.legs, park.box?.base]) {
  check(isColour(part?.colour) && isColour(part?.shade), 'park rail and box legs and bases', 'need colour and shade');
 }
 const box = park.box || {};
 check(isColour(box.top?.colour) && isColour(box.top?.edge), 'park.box.top', 'needs colour and edge');
 check(isColour(box.side?.colour) && isColour(box.side?.shade) && isColour(box.side?.end), 'park.box.side',
  'needs colour, shade and end');
 check(isNum(park.pistePole?.heightM) && isNum(park.pistePole?.topM), 'park.pistePole', 'needs heightM and topM');
}

function checkCameraUiRider(look) {
 const cam = look.camera || {};
 check(isNum(cam.lookAheadM) && isNum(cam.riderMarginDeg), 'camera', 'needs lookAheadM and riderMarginDeg');
 check(isFn(cam.partialPitchDeg), 'camera.partialPitchDeg', 'must be a function');
 check(look.ui && typeof look.ui === 'object', 'ui', 'is missing');
 for (const [k, v] of Object.entries(look.ui)) {
  check(/^--[a-z][a-z0-9-]*$/.test(k) && typeof v === 'string' && v !== '', 'ui[\'' + k + '\']',
   'must be a --custom-property with a value');
 }
 const rd = look.rider || {};
 check(isFn(rd.project), 'rider.project', 'must be a function');
 for (const rig of RIGS) {
  check(rd.poses && Array.isArray(rd.poses[rig]) && rd.poses[rig].length > 0, 'rider.poses.' + rig, 'is empty');
 }
 check(isNum(rd.keylineM) && rd.keylineM > 0, 'rider.keylineM', 'must be > 0');
 check(isNum(rd.meanSlopeDeg), 'rider.meanSlopeDeg', 'NaN');
 check(typeof rd.stanceStorageKey === 'string' && rd.stanceStorageKey !== '', 'rider.stanceStorageKey', 'is empty');
}

/** Checks a Look's whole shape (and that every role resolves); throws an Error naming the field. Returns the look. */
export function validateLook(look) {
 check(look && typeof look === 'object', '', 'is not an object');
 check(typeof look.version === 'string' && look.version !== '', 'version', 'is empty');
 checkColours(look);
 checkSkyAndFog(look);
 checkSprites(look);
 checkPark(look);
 checkCameraUiRider(look);
 return look;
}
