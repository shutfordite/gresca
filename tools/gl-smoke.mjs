// The GPU smoke test: opens a few scenes with the GPU terrain (?renderer=gl) in headless Chrome on software WebGL
// (SwiftShader), checks each drew a real frame on the GPU with no page errors or lost context, and saves a small
// screenshot of each into shots/gl/. CI has no GPU, so every other browser tool forces ?renderer=cpu; this is the one
// check of the renderer players get. Slow (seconds a frame), so it draws few frames at a small size.
// Usage: npm run smoke:gl [-- scene ...]  (default: GL_SCENES). Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to use an
// installed Chrome. Exits 1 when any scene fails.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from './bench/serve.mjs';
import { judgeScene } from './gl-smoke-check.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'shots', 'gl');
const VIEWPORT = { width: 410, height: 590 }; // CSS px: half an iPad, to keep software WebGL quick
// scenes from src/scenes.js (lit terrain, trees, rider and shadow; behind-tree: a tree hides the rider), and MAP_SCENES
const GL_SCENES = ['carve-board', 'carve-ski', 'behind-tree', 'el-tarter-wide'];
// Real-map scenes: a map, where to put the rider (Gresca.place: s, d m on the course) and the camera mode. On El
// Tarter, 900 m across from s 600 is 400 m outside the CPU's 1000 x 2450 m paint window (ADR 0015, G7b), on a lit
// slope; the high camera (C) looks furthest.
const MAP_SCENES = Object.freeze({
 'el-tarter-wide': Object.freeze({ map: 'el-tarter', place: Object.freeze({ s: 600, d: 900 }), cam: 'C' }),
});
const MAP_FRAMES = 12; // frames a real-map scene draws first: the camera settles behind the placed rider
const FRAMES = 3; // frames drawn before reading the pixels, so baked textures and shadows are in
const FRAME_DT_S = 1 / 30; // s per frame
const LOAD_TIMEOUT_MS = 180000; // ms to build the mountain and compile the shaders in software
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// The page's URL for a scene: a named scene on the test slope, or a real map (MAP_SCENES).
function sceneUrl(base, scene) {
 const real = MAP_SCENES[scene];
 if (real) return `${base}/?map=${encodeURIComponent(real.map)}&renderer=gl&cam=${real.cam}`;
 return `${base}/?map=test&renderer=gl&scene=${encodeURIComponent(scene)}`;
}

// Opens one scene on the GPU, draws a few frames and reports what the page saw; writes the screenshot.
async function check(browser, base, scene) {
 const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
 const errors = [];
 page.on('pageerror', (e) => errors.push(e.message));
 await page.goto(sceneUrl(base, scene));
 const real = MAP_SCENES[scene] || null;
 // a named scene hides the menu once it is in place; a real map stops at the menu, ready to drop in
 await page.waitForFunction((isReal) => window.Gresca && (isReal ? window.Gresca.state().phase === 'ready'
  : document.getElementById('msg').hidden), real !== null, { timeout: LOAD_TIMEOUT_MS, polling: 500 });
 const report = await page.evaluate(([n, dt, place]) => {
  const G = window.Gresca;
  if (place) G.place(place);
  for (let i = 0; i < n; i++) G.frame(dt);
  const renderer = G.debug.renderer();
  const canvas = document.querySelector('canvas:not(#c):not(#mc)');
  const gl = canvas ? canvas.getContext('webgl2') : null;
  let pixels = [];
  if (gl) {
   // read in the same task as the frame, before the browser composites and clears the drawing buffer
   G.frame(dt);
   const w = gl.drawingBufferWidth;
   const h = gl.drawingBufferHeight;
   const buf = new Uint8Array(w * h * 4);
   gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
   pixels = Array.from(buf.filter((_, i) => i % 64 < 4)); // every 16th pixel is plenty to judge
  }
  // pixels drawn on the 2D screen canvas over the GL one (none: the rider and spray are in the GL scene)
  const screen = document.getElementById('c');
  const ink = screen.getContext('2d').getImageData(0, 0, screen.width, screen.height).data;
  let overlayInk = 0;
  for (let i = 3; i < ink.length; i += 4) if (ink[i] !== 0) overlayInk++;
  return { renderer, pixels, overlayInk };
 }, [real ? MAP_FRAMES : FRAMES, FRAME_DT_S, real ? real.place : null]);
 const file = path.join(OUT, `${scene}.png`);
 await page.screenshot({ path: file });
 await page.close();
 return { scene, file: path.relative(ROOT, file), problems: judgeScene({ ...report, errors }) };
}

async function main() {
 const wanted = process.argv.length > 2 ? process.argv.slice(2) : GL_SCENES;
 fs.mkdirSync(OUT, { recursive: true });
 const server = await serve(ROOT);
 const base = `http://127.0.0.1:${server.address().port}`;
 const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: CHROME_ARGS,
 });
 let failed = 0;
 try {
  for (const scene of wanted) {
   const r = await check(browser, base, scene);
   if (r.problems.length) failed++;
   console.log(`${r.problems.length ? 'FAIL' : 'ok'} ${scene} -> ${r.file}`);
   for (const p of r.problems) console.log('  ' + p);
  }
 } finally {
  await browser.close();
  server.close();
 }
 process.exitCode = failed ? 1 : 0;
}

await main();
