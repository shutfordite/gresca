// The synthetic terrain and course files of the map-loader tests, as the map compiler writes them: an inclined plane
// with a bump and a curving piste (a pair is about 0.4 s to make). makePair(features) gives fresh parsed objects.
import { compileTerrain, compileCourse, createProjection } from '../tools/map-compiler/core.js';
import { selectParts, runCourse } from '../src/world/map-file/course-run.js';

const CENTRE = Object.freeze({ lat: 42.58, lon: 1.65 });
const CONFIG = Object.freeze({ id: 'slope-map', name: 'Slope Map', centre: CENTRE, widthM: 1400, lengthM: 2600,
 cellM: 14 });
const PROJECTION = createProjection(CENTRE.lat, CENTRE.lon);
const SURFACE_TOL_M = 0.15; // m: the file's 0.1 m rounding (half of it) plus the bicubic's error on the bump

// The synthetic ground (m): a plane falling 0.28 m per m to the south and rising 0.05 m per m east, with a 3 m bump.
export const pisteX = (y) => 180 * Math.sin(y / 330); // m east of the piste's centreline at north y
const BUMP = Object.freeze({ x: pisteX(-200), y: -200, sigma: 20, height: 3 });
export const surface = (x, y) => 2300 + 0.28 * y + 0.05 * x +
 BUMP.height * Math.exp(-((x - BUMP.x) ** 2 + (y - BUMP.y) ** 2) / (2 * BUMP.sigma ** 2));

const SOURCES = [
 { role: 'elevation', name: 'Synthetic', url: 'https://example.invalid/', licence: 'test only',
  attribution: 'Synthetic elevation', retrieved: '2026-11-25', files: 1, sha256: '' },
 { role: 'pistes', name: 'Synthetic pistes', url: 'https://example.invalid/', licence: 'ODbL-1.0',
  attribution: '(c) OpenStreetMap contributors', retrieved: '2026-11-25', files: 1, sha256: '' },
];

// The piste from the north end (y 1100) to the south (y -1100), as lon/lat lines the compiler places.
function pisteLine() {
 const ll = {};
 const line = [];
 for (let y = 1100; y >= -1100; y -= 25) {
  PROJECTION.toLatLon(pisteX(y), y, ll);
  line.push([ll.lon, ll.lat]);
 }
 return line;
}

// {terrain, course}: fresh parsed objects every call, so a test may break them. features: the course file's park
// features (a version 2 file, ADR 0012), or none (version 1).
export function makePair(features) {
 const dem = { heightAt: (lat, lon) => surface(...enuOf(lat, lon)), fixes: { voids: 0, spikes: 0 } };
 const piste = { id: 'run-1', osm: ['way/1'], name: 'Curve', difficulty: 'intermediate', grooming: 'classic',
  area: false, lines: [pisteLine()] };
 const terrain = compileTerrain({ config: CONFIG, dem, pistes: [piste], sources: SOURCES });
 const run = { osm: ['way/1'] };
 const length = runCourse(terrain, selectParts(terrain, run).parts).length;
 const course = compileCourse({
  terrain, run, finishS: Math.floor(length - 40), sun: { azimuthDeg: 200, elevationDeg: 20 }, treeSet: 'pine',
  kickers: [{ s: 600, d: -9, halfWidth: 3, depth: 6, big: false }],
  rails: [{ s0: 900, s1: 915, d: 9, h: 0.4, t: 'rail' }],
  features,
 });
 return { terrain: JSON.parse(JSON.stringify(terrain)), course: JSON.parse(JSON.stringify(course)), length };
}

function enuOf(lat, lon) {
 const p = { x: 0, y: 0 };
 PROJECTION.toEnu(lat, lon, p);
 return [p.x, p.y];
}

