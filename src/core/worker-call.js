// Calls into a module worker by request kind, with progress, and the in-thread fallback (ADR 0017). No globals.

/** The message types a worker posts back: {id, type: 'progress', phase, fraction}, 'done' {value}, 'error'. */
export const WORKER_REPLY = Object.freeze({
 PROGRESS: 'progress',
 DONE: 'done',
 ERROR: 'error',
});

const isPlainObject = (v) => {
 const proto = Object.getPrototypeOf(v);
 return proto === Object.prototype || proto === null;
};

/**
 * The ArrayBuffers under value (itself, typed arrays and DataViews, inside plain objects and arrays), each once: the
 * transfer list that moves them instead of copying. A buffer listed here is detached on the sending side.
 */
export function transferablesOf(value) {
 const buffers = new Set();
 const seen = new Set();
 const visit = (v) => {
  if (v === null || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  if (v instanceof ArrayBuffer) buffers.add(v);
  else if (ArrayBuffer.isView(v)) visit(v.buffer);
  else if (Array.isArray(v) || isPlainObject(v)) Object.values(v).forEach(visit);
 };
 visit(value);
 return [...buffers];
}

// Runs one request {id, kind, payload} from tasks and posts its progress, then its value (buffers transferred) or
// its error. A task is (payload, progress) -> value or a promise of it; progress(phase, fraction) posts at once.
async function answer(port, tasks, request) {
 const { id, kind, payload } = request;
 const progress = (phase, fraction) => port.postMessage({ id, type: WORKER_REPLY.PROGRESS, phase, fraction });
 try {
  if (!Object.hasOwn(tasks, kind)) throw new Error('worker: no task named "' + kind + '"');
  const value = await tasks[kind](payload, progress);
  port.postMessage({ id, type: WORKER_REPLY.DONE, value }, transferablesOf(value));
 } catch (e) {
  port.postMessage({ id, type: WORKER_REPLY.ERROR, name: e.name, message: e.message });
 }
}

/**
 * The worker's side: answers every request posted to port (a worker's `self`, or a MessagePort in tests) from the
 * frozen table tasks ({kind: (payload, progress) -> value}). Requests run as they arrive, each to its own reply.
 */
export function serveRequests(port, tasks) {
 port.addEventListener('message', (event) => answer(port, tasks, event.data));
}

/**
 * The main thread's side of one worker (a Worker, a MessagePort in tests, or null for none). Returns {call,
 * usesWorker}. call(kind, payload, {fallback, onProgress, transfer}) resolves to the task's value, calling
 * onProgress(phase, fraction) as the worker reports it; a task's error rejects with an Error of the worker's message.
 * With no worker, or once the worker fails as a whole (its script did not load, or a message could not be read),
 * the call runs fallback(payload, onProgress) here instead, the same pure function, and warn(message) says so once.
 * transfer: buffers of the payload to move rather than copy (default none: the caller keeps its payload).
 */
export function createWorkerClient(worker, warn) {
 const pending = new Map(); // request id -> {payload, fallback, onProgress, resolve, reject}
 let nextId = 1;
 let usesWorker = worker !== null;

 const runHere = (job) => Promise.resolve()
  .then(() => job.fallback(job.payload, job.onProgress))
  .then(job.resolve, job.reject);

 function onMessage(event) {
  const reply = event.data;
  const job = pending.get(reply.id);
  if (!job) return;
  if (reply.type === WORKER_REPLY.PROGRESS) {
   job.onProgress(reply.phase, reply.fraction);
   return;
  }
  pending.delete(reply.id);
  if (reply.type === WORKER_REPLY.DONE) job.resolve(reply.value);
  else job.reject(Object.assign(new Error(reply.message), { name: reply.name }));
 }

 // The worker as a whole failed: stop using it and run every waiting call here, from the start.
 function onFailure(event) {
  if (!usesWorker) return;
  usesWorker = false;
  warn('Gresca: the worker failed (' + (event.message || event.type) + '); working on the main thread');
  worker.removeEventListener('message', onMessage);
  if (worker.terminate) worker.terminate();
  const jobs = [...pending.values()];
  pending.clear();
  jobs.forEach(runHere);
 }

 if (usesWorker) {
  worker.addEventListener('message', onMessage);
  worker.addEventListener('error', onFailure);
  worker.addEventListener('messageerror', onFailure);
 }

 function call(kind, payload, { fallback, onProgress = () => {}, transfer = [] } = {}) {
  if (typeof fallback !== 'function') throw new TypeError('worker call "' + kind + '": give the in-thread fallback');
  return new Promise((resolve, reject) => {
   const job = { payload, fallback, onProgress, resolve, reject };
   if (!usesWorker) {
    runHere(job);
    return;
   }
   const id = nextId++;
   pending.set(id, job);
   worker.postMessage({ id, kind, payload }, transfer);
  });
 }

 return Object.freeze({
  call,
  /** True while calls go to the worker; false with none, or after it failed. */
  get usesWorker() { return usesWorker; },
 });
}
