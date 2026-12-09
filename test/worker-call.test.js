// @areas shared
// The worker seam (ADR 0017): core/worker-call.js's request protocol over a real MessageChannel (as a Worker would
// carry it, with transfer), its in-thread fallback, and the world worker's entry dispatching by kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerClient, serveRequests, transferablesOf } from '../src/core/worker-call.js';

const noWarn = () => assert.fail('no warning expected');

// A client and a worker side joined by a MessageChannel; close() ends both ports so the test can exit.
function channel(tasks, warn = noWarn) {
 const { port1, port2 } = new MessageChannel();
 serveRequests(port2, tasks);
 return { client: createWorkerClient(port1, warn), close: () => port1.close() };
}

// A stand-in Worker whose 'error' the test fires: records what was posted and whether it was terminated.
function fakeWorker() {
 const worker = new EventTarget();
 worker.posted = [];
 worker.terminated = false;
 worker.postMessage = (message) => worker.posted.push(message);
 worker.terminate = () => { worker.terminated = true; };
 return worker;
}

const notHere = () => assert.fail('the fallback must not run while the worker answers');

test('a call runs in the worker, reports progress in order, and moves the result\'s buffers, not copies', async () => {
 let kept = null;
 const tasks = Object.freeze({
  cells(payload, progress) {
   progress('heights', 0.25);
   progress('trees', 1);
   kept = { cells: new Float32Array(payload.n).fill(7), label: 'grid' };
   return kept;
  },
 });
 const { client, close } = channel(tasks);
 const seen = [];
 const value = await client.call('cells', { n: 4 }, {
  fallback: notHere,
  onProgress: (phase, fraction) => seen.push(phase + ' ' + fraction),
 });
 close();
 assert.deepEqual(seen, ['heights 0.25', 'trees 1']);
 assert.deepEqual([...value.cells], [7, 7, 7, 7]);
 assert.equal(value.label, 'grid');
 assert.equal(kept.cells.byteLength, 0, 'the worker\'s buffer is detached: it was transferred, not copied');
 assert.equal(client.usesWorker, true);
});

test('calls in flight together each get their own answer', async () => {
 const tasks = Object.freeze({ double: async (x) => 2 * x });
 const { client, close } = channel(tasks);
 const answers = await Promise.all([1, 2, 3].map((x) => client.call('double', x, { fallback: notHere })));
 close();
 assert.deepEqual(answers, [2, 4, 6]);
});

test('a task that throws, or a kind with no task, rejects with the worker\'s message and does not run the fallback',
 async () => {
  const tasks = Object.freeze({
   broken() { throw new RangeError('map-loader: the terrain file is not valid'); },
  });
  const { client, close } = channel(tasks);
  await assert.rejects(client.call('broken', null, { fallback: notHere }),
   { name: 'RangeError', message: 'map-loader: the terrain file is not valid' });
  await assert.rejects(client.call('missing', null, { fallback: notHere }), /no task named "missing"/);
  close();
  assert.equal(client.usesWorker, true, 'a task\'s error is the task\'s, not the worker\'s');
 });

test('with no worker the fallback runs here, with the payload and the progress callback', async () => {
 const client = createWorkerClient(null, noWarn);
 const seen = [];
 const value = await client.call('anything', { n: 3 }, {
  fallback: async (payload, progress) => {
   progress('trees', 1);
   return payload.n + 1;
  },
  onProgress: (phase) => seen.push(phase),
 });
 assert.equal(value, 4);
 assert.deepEqual(seen, ['trees']);
 assert.equal(client.usesWorker, false);
 await assert.rejects(client.call('x', null, { fallback: () => { throw new Error('bad map'); } }), /bad map/);
 assert.throws(() => client.call('x', null, {}), /give the in-thread fallback/);
});

test('a worker that fails as a whole hands its waiting calls to the fallback, warns once and is not used again',
 async () => {
  const worker = fakeWorker();
  const warnings = [];
  const client = createWorkerClient(worker, (message) => warnings.push(message));
  const here = (payload) => 'here ' + payload;
  const first = client.call('load', 'a', { fallback: here });
  const second = client.call('load', 'b', { fallback: here });
  assert.deepEqual(worker.posted.map((m) => [m.id, m.kind, m.payload]), [[1, 'load', 'a'], [2, 'load', 'b']]);
  worker.dispatchEvent(Object.assign(new Event('error'), { message: 'SyntaxError: import' }));
  worker.dispatchEvent(new Event('messageerror'));
  assert.deepEqual(await Promise.all([first, second]), ['here a', 'here b']);
  assert.equal(await client.call('load', 'c', { fallback: here }), 'here c');
  assert.equal(worker.posted.length, 2, 'nothing more is posted to a failed worker');
  assert.equal(worker.terminated, true);
  assert.equal(client.usesWorker, false);
  assert.deepEqual(warnings, ['Gresca: the worker failed (SyntaxError: import); working on the main thread']);
 });

test('a reply for no waiting call is ignored', async () => {
 const worker = fakeWorker();
 const client = createWorkerClient(worker, noWarn);
 const call = client.call('load', 'a', { fallback: notHere });
 worker.dispatchEvent(Object.assign(new Event('message'), { data: { id: 9, type: 'done', value: 'stray' } }));
 worker.dispatchEvent(Object.assign(new Event('message'), { data: { id: 1, type: 'done', value: 'mine' } }));
 assert.equal(await call, 'mine');
});

test('transferablesOf finds each buffer once, inside plain objects and arrays, and nothing else', () => {
 const shared = new ArrayBuffer(8);
 const value = {
  a: new Float32Array(shared),
  b: [new Uint8Array(shared, 4), new DataView(new ArrayBuffer(2))],
  c: { d: new ArrayBuffer(1), n: 3, s: 'x', nothing: null },
  instance: new Map([[1, new Float32Array(1)]]),
 };
 value.c.self = value; // a cycle is walked once
 const found = transferablesOf(value);
 assert.equal(found.length, 3);
 assert.ok(found.includes(shared) && found.includes(value.b[1].buffer) && found.includes(value.c.d));
 assert.deepEqual(transferablesOf(5), []);
});

test('the world worker\'s entry serves requests on its own self', async () => {
 const { port1, port2 } = new MessageChannel();
 globalThis.self = port2;
 try {
  await import('../src/workers/world.js');
 } finally {
  delete globalThis.self;
 }
 const client = createWorkerClient(port1, noWarn);
 await assert.rejects(client.call('nothing-yet', null, { fallback: notHere }), /no task named "nothing-yet"/);
 port1.close();
});
