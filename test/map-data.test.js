// @areas world shared
// The map load split (ADR 0017): the same MapData that a worker posts rebuilds the world loadMap makes. The posting is
// a real MessageChannel with transferablesOf (core/worker-call.js), so a function or class instance in MapData, or a
// buffer used after its transfer, fails here. The pair is synthetic and has a park (jumps and rails) to cross it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerClient, serveRequests } from '../src/core/worker-call.js';
import { buildMapData, loadMap, loadMapSteps } from '../src/world/map-loader.js';
import { makePair } from './map-pair.js';
import { parkAt } from './park-fixtures.js';
import { worldFromMapData } from '../src/world/map-world.js';

const PAIR = makePair(parkAt(300));
const TEXTS = Object.freeze({ terrain: JSON.stringify(PAIR.terrain), course: JSON.stringify(PAIR.course) });
const SAMPLE_STEP_M = 97; // m between the terrain samples compared

// A client over a MessageChannel to a world-worker stand-in with the real task, so nothing is cloned but what a
// worker would clone. close() ends the channel.
function workerChannel() {
 const { port1, port2 } = new MessageChannel();
 serveRequests(port2, Object.freeze({ mapData: buildMapData }));
 const client = createWorkerClient(port1, (message) => assert.fail('no worker failure expected: ' + message));
 return { client, close: () => port1.close() };
}

const fallbackNotRun = () => assert.fail('the in-thread fallback must not run while the worker answers');

test('the world rebuilt from MapData posted through a MessageChannel equals loadMap\'s', async () => {
 const { client, close } = workerChannel();
 const data = await client.call('mapData', TEXTS, { fallback: fallbackNotRun });
 close();
 const posted = worldFromMapData(data);
 const direct = loadMap(PAIR.terrain, PAIR.course);
 const at = { a: { gx: 0, gy: 0 }, b: { gx: 0, gy: 0 } };
 const pa = {};
 const pb = {};
 const { bounds } = direct.terrain;
 for (let x = bounds.minX + 5; x < bounds.maxX; x += SAMPLE_STEP_M) {
  for (let y = bounds.minY + 5; y < bounds.maxY; y += SAMPLE_STEP_M) {
   assert.equal(posted.terrain.height(x, y), direct.terrain.height(x, y));
   assert.deepEqual(posted.terrain.gradient(x, y, at.a), direct.terrain.gradient(x, y, at.b));
   assert.deepEqual(posted.course.project(x, y, pa), direct.course.project(x, y, pb));
   assert.equal(posted.slopes.classAt(x, y), direct.slopes.classAt(x, y));
   assert.equal(posted.corridor.contains(x, y), direct.corridor.contains(x, y));
  }
 }
 assert.equal(posted.course.length, direct.course.length);
 assert.equal(posted.course.widthAt(300), direct.course.widthAt(300));
 assert.deepEqual([posted.course.startS, posted.course.finishS], [direct.course.startS, direct.course.finishS]);
 assert.deepEqual(posted.course.kickers, direct.course.kickers);
 assert.deepEqual(posted.course.rails, direct.course.rails);
 assert.deepEqual(posted.course.features, direct.course.features);
 assert.ok(posted.course.features.jumps.length > 0 && posted.course.rails.length > 0, 'the pair has a park');
 assert.deepEqual(posted.treeArr, direct.treeArr);
 assert.ok(posted.treeArr.length > 100);
 const nearP = [];
 const nearD = [];
 for (const tree of direct.treeArr.filter((_, i) => i % 50 === 0)) {
  const n = posted.trees.near(tree.x, tree.y, nearP);
  assert.equal(n, direct.trees.near(tree.x, tree.y, nearD));
  assert.deepEqual(nearP.slice(0, n), nearD.slice(0, n));
 }
 assert.ok(posted.treeCells.get([...posted.treeCells.keys()][0]) === posted.treeArr[0], 'one object per tree');
 assert.deepEqual(posted.corridor.stats(), direct.corridor.stats());
 assert.equal(posted.corridor.stats().built, posted.corridor.stats().members, 'every tile arrives built');
 for (const key of ['id', 'name', 'credits', 'licence', 'warnings', 'sky', 'piste']) {
  assert.deepEqual(posted[key], direct[key], key);
 }
 assert.deepEqual([posted.slopes.before, posted.slopes.after, posted.slopes.spikesRepaired],
  [direct.slopes.before, direct.slopes.after, direct.slopes.spikesRepaired]);
 assert.ok(Object.isFrozen(posted.sky) && Object.isFrozen(posted.piste) && Object.isFrozen(posted.slopes));
});

test('the worker keeps no buffer it sent: the task\'s result is detached on its side', async () => {
 const { port1, port2 } = new MessageChannel();
 let kept = null;
 serveRequests(port2, Object.freeze({
  mapData: async (payload, progress) => {
   kept = await buildMapData(payload, progress);
   return kept;
  },
 }));
 const client = createWorkerClient(port1, () => {});
 const data = await client.call('mapData', TEXTS, { fallback: fallbackNotRun });
 port1.close();
 assert.equal(kept.heights.byteLength, 0, 'heights moved, not copied');
 assert.equal(kept.corridor.nodes.byteLength, 0, 'tiles moved, not copied');
 assert.ok(data.heights.byteLength > 0 && data.corridor.nodes.byteLength > 0 && data.trees.xy.byteLength > 0);
});

test('buildMapData reports the phases and fractions of loadMapSteps, awaiting the progress callback each time', async () => {
 const expected = [];
 for (const steps = loadMapSteps(TEXTS.terrain, TEXTS.course); ; ) {
  const step = steps.next();
  if (step.done) break;
  expected.push(step.value);
 }
 const seen = [];
 let waiting = 0;
 const data = await buildMapData(TEXTS, (phase, fraction) => {
  seen.push({ phase, fraction });
  return new Promise((resolve) => {
   waiting++;
   setImmediate(resolve);
  });
 });
 assert.deepEqual(seen, expected);
 assert.equal(waiting, expected.length);
 assert.equal(data.id, PAIR.terrain.id);
});

test('worker progress arrives in order, and an invalid file rejects with the loader\'s message', async () => {
  const { client, close } = workerChannel();
  const phases = [];
  await client.call('mapData', TEXTS, { fallback: fallbackNotRun, onProgress: (phase) => phases.push(phase) });
  assert.equal(phases[0], 'validate');
  assert.equal(phases[phases.length - 1], 'trees');
  const broken = JSON.parse(TEXTS.terrain);
  broken.heights.fnv1a32 = '00000000';
  await assert.rejects(
   client.call('mapData', { terrain: JSON.stringify(broken), course: TEXTS.course }, { fallback: fallbackNotRun }),
   /the terrain file is not valid[\s\S]*slope-map\.terrain\.json/);
  close();
 });

test('with no worker the same call runs the fallback here and gives the same MapData', async () => {
 const client = createWorkerClient(null, () => assert.fail('no warning without a worker'));
 const phases = [];
 const data = await client.call('mapData', TEXTS, { fallback: buildMapData, onProgress: (p) => phases.push(p) });
 assert.deepEqual([...new Set(phases)], ['validate', 'heights', 'course', 'corridor', 'trees']);
 assert.deepEqual(worldFromMapData(data).treeArr, loadMap(PAIR.terrain, PAIR.course).treeArr);
});
