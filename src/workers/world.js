// The world worker (ADR 0017): builds a map's world off the main thread and answers requests about it by kind.
// With src/main.js, the only file that reads a global, and only `self` (the worker's scope).
import { serveRequests } from '../core/worker-call.js';

// The tasks by request kind: (payload, progress) -> plain data and typed arrays (no functions: they cannot be
// posted). G8: S5 adds the map load here, S4 the GPU bakes (ADR 0017, "What S5 does").
const TASKS = Object.freeze({});

serveRequests(self, TASKS);
