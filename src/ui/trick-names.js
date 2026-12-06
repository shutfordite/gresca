// The name of a trick (from a score SimEvent's flips and spin) and of a grind (from a grindEnd's style): the sim
// holds no naming code.
// holds no naming code).

const FLIP_WORDS = Object.freeze(['', '', 'Double ', 'Triple ', 'Quad ']); // the prefix for n flips; more are '5x '

/**
 * The name of a trick: turns is the signed whole flip rotations (+ front, - back, 0 none), degrees the spin rounded to
 * 180. '' with no flip (a plain spin keeps its '<degrees> Air'), else 'Front flip', 'Double backflip 360', ...
 */
export function trickName(turns, degrees) {
 const n = Math.abs(turns);
 if (n === 0) return '';
 const count = n < FLIP_WORDS.length ? FLIP_WORDS[n] : n + 'x ';
 const base = turns > 0 ? (count ? 'front flip' : 'Front flip') : (count ? 'backflip' : 'Backflip');
 return count + base + (degrees ? ' ' + degrees : '');
}

// The grind names by rig. The skis' own names are an owner's call (K6 report): a ski slides straight, or across
// the rail from the front side or the blind side.
const GRIND_NAMES = Object.freeze({
 board: Object.freeze({ '5050': '50-50', boardslide: 'Boardslide', lipslide: 'Lipslide' }),
 ski: Object.freeze({ '5050': 'Straight slide', boardslide: 'Frontside slide', lipslide: 'Blindside slide' }),
});

/** The name of a grind: style is a grindEnd's style (absent: '5050'), rig 'board' | 'ski'. '50-50', 'Lipslide', ... */
export function grindName(style, rig) {
 const names = GRIND_NAMES[rig] || GRIND_NAMES.board;
 return names[style || '5050'] || names['5050'];
}

/** A grind's popup name with its length: '50-50 12 m'; no length under 1 m. dist: m ground on the rail. */
export function grindWithLength(name, dist) {
 const metres = Math.round(dist);
 return metres >= 1 ? name + ' ' + metres + ' m' : name;
}

/** A combo: a grind that left into one run of air with a flip: 'Lipslide to Backflip'. flipName from trickName(). */
export function comboName(grind, flipName) {
 return grind + ' to ' + flipName;
}
