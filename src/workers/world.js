// The world worker (ADR 0017): builds a map's world off the main thread and answers requests about it by kind.
// With src/main.js, the only file that reads a global, and only `self` (the worker's scope).
import { serveRequests } from '../core/worker-call.js';
import { buildMapData } from '../world/map-loader.js';

// The tasks by request kind: (payload, progress) -> plain data and typed arrays (no functions: they cannot be
// posted). mapData: the real map's load, {terrain, course} JSON texts -> MapData (world/map-loader.js). G8: S4 adds
// the GPU bakes (ADR 0017).
const TASKS = Object.freeze({
 mapData: buildMapData,
});

serveRequests(self, TASKS);
