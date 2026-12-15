// End-to-end gate on the real build: opens dist/index.html via file:// in an installed browser.
// Headed by default, because only then is the GPU (and the FPS number) real.
// Usage: node tools/e2e_smoke.mjs [--channel chrome|msedge] [--headless] [--seconds 10]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const { values: opt } = parseArgs({
  options: {
    channel: { type: 'string', default: 'chrome' },
    headless: { type: 'boolean', default: false },
    seconds: { type: 'string', default: '10' },
  },
});
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const shots = path.join(root, 'shots/f0');
const url = `${pathToFileURL(path.join(root, 'dist/index.html')).href}?debug=1`;
const SIZES = [
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
  [1080, 1920],
];
let failures = 0;

/** @param {string} name @param {unknown} ok @param {unknown} [detail] */
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  ${detail}`}`);
}

/** Opens the game and records every console problem and non-file request. */
async function open(browser, init) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    if (!/^(file|data|blob):/.test(r.url())) problems.push(`network: ${r.url()}`);
  });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  return { page, problems };
}

const steps = (page) => page.evaluate(() => window.__APEX__.race.steps);
const paused = (page) => page.evaluate(() => window.__APEX__.app.paused);

/** Independent rAF measurement; does not trust the game's own stats. */
async function measureFps(page, seconds) {
  return page.evaluate(async (ms) => {
    const game = window.__APEX__;
    const times = [];
    const heap = [];
    const firstStep = game.race.steps;
    await new Promise((done) => {
      const tick = (t) => {
        times.push(t);
        if (times.length % 30 === 0) heap.push(performance.memory.usedJSHeapSize / 1048576);
        if (t - times[0] < ms) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    const dts = times.slice(1).map((t, i) => t - times[i]);
    const span = times.at(-1) - times[0];
    dts.sort((a, b) => a - b);
    const gl = game.renderer.three.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      fps: (dts.length * 1000) / span,
      avg: span / dts.length,
      p95: dts[Math.floor(dts.length * 0.95)],
      p99: dts[Math.floor(dts.length * 0.99)],
      stepsPerSecond: ((game.race.steps - firstStep) * 1000) / span,
      sim: game.stats.simMs,
      render: game.stats.renderMs,
      calls: game.renderer.three.info.render.calls,
      tris: game.renderer.three.info.render.triangles,
      heapMin: Math.min(...heap),
      heapMax: Math.max(...heap),
    };
  }, seconds * 1000);
}

async function testPerformance(page) {
  await page.waitForTimeout(1500);
  const r = await measureFps(page, Number(opt.seconds));
  const f = (v, d = 2) => v.toFixed(d);
  console.log(`INFO  GPU: ${r.gpu}`);
  check('at least 40 FPS', r.fps >= 40, `${f(r.fps)} fps, p95 ${f(r.p95)}, p99 ${f(r.p99)} ms`);
  check('120 sim steps/s', Math.abs(r.stepsPerSecond - 120) <= 1.5, f(r.stepsPerSecond));
  console.log(
    `INFO  sim ${f(r.sim, 3)} ms, render ${f(r.render, 3)} ms, draws ${r.calls}, tris ${r.tris}, heap ${f(r.heapMin, 1)}-${f(r.heapMax, 1)} MB`
  );
}

async function testLetterbox(page, label) {
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const box = document.getElementById('viewport').getBoundingClientRect();
      const stage = document.getElementById('stage').getBoundingClientRect();
      const canvas = document.getElementById('view');
      return {
        box: [box.left, box.top, box.width, box.height],
        stage: [stage.width, stage.height],
        buffer: [canvas.width, canvas.height],
        scale: window.__APEX__.renderer.governor.scale,
        scroll: document.documentElement.scrollHeight > innerHeight,
      };
    });
    const [left, top, bw, bh] = r.box;
    const ok =
      Math.abs(bw / bh - 16 / 9) < 0.005 &&
      Math.abs(left * 2 + bw - w) <= 1 &&
      Math.abs(top * 2 + bh - h) <= 1 &&
      (Math.abs(bw - w) < 1 || Math.abs(bh - h) < 1) &&
      Math.abs(r.stage[0] - bw) <= 1 &&
      !r.scroll &&
      (label !== 'scene' || Math.abs(r.buffer[0] - bw * r.scale) <= 1);
    await page.screenshot({ path: path.join(shots, `${label}_${w}x${h}.png`) });
    check(
      `letterbox ${label} ${w}x${h}`,
      ok,
      `box ${r.box.join(',')} buffer ${r.buffer.join('x')}`
    );
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
}

async function testInputAndPause(page) {
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(100);
  const frame = await page.evaluate(() => ({ ...window.__APEX__.race.inputs[0] }));
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ArrowLeft');
  check('keyboard reaches InputFrame', frame.throttle === 1 && frame.steer === 1);

  const hidden = () => page.locator('#dev-overlay').isHidden();
  await page.keyboard.press('F3');
  const off = await hidden();
  await page.keyboard.press('F3');
  check('F3 toggles overlay', off && !(await hidden()));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const before = await steps(page);
  await page.waitForTimeout(1000);
  const frozen = (await steps(page)) === before;
  await page.screenshot({ path: path.join(shots, 'pause.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const jump = (await steps(page)) - before;
  check('Esc pauses, resumes without dt jump', frozen && jump > 0 && jump < 40, `+${jump} steps`);

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(50);
  const auto = await paused(page);
  await page.locator('#pause-notice').click();
  await page.waitForTimeout(50);
  check('blur auto-pauses, click resumes', auto && !(await paused(page)));
}

/** Number of lit pixels in the middle of the canvas, read right after a draw. */
const litPixels = (page) =>
  page.evaluate(() => {
    const { renderer, view, camera } = window.__APEX__;
    renderer.draw(view.scene, camera.camera);
    const gl = renderer.three.getContext();
    const px = new Uint8Array(200 * 200 * 4);
    const x = gl.drawingBufferWidth / 2 - 100;
    gl.readPixels(x, gl.drawingBufferHeight / 2 - 100, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) lit++;
    return lit;
  });

async function testContextLoss(page) {
  const before = await litPixels(page);
  await page.evaluate(() => {
    const gl = window.__APEX__.renderer.three.getContext();
    window.__lose = gl.getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  await page.waitForTimeout(300);
  const lost = await paused(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const locked = await paused(page);
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForTimeout(500);
  const waiting = await paused(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const after = await litPixels(page);
  check(
    'context lost -> paused -> restored -> renders',
    lost && locked && waiting && !(await paused(page)) && before > 1000 && after > 1000,
    `lit pixels ${before} -> ${after}`
  );
}

async function testErrorScreen(browser) {
  const { page, problems } = await open(browser);
  await page.evaluate(() => {
    window.__APEX__.race.step = () => {
      throw new Error('Injected test failure');
    };
  });
  await page.waitForTimeout(200);
  const log = await page.locator('[data-log]').inputValue();
  check('error in loop shows error screen with log', log.includes('Injected test failure'));
  check('error reported once, loop stopped', problems.length === 1, problems.length);
  await page.keyboard.press('Enter');
  const label = await page.locator('[data-copy]').textContent();
  check('Copy log works from keyboard', label === 'Copied', label);
  await testLetterbox(page, 'error');
  await page.close();

  const noGl = await open(browser, () => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await noGl.page.waitForTimeout(200);
  const visible = await noGl.page.locator('#error-screen').isVisible();
  check('missing WebGL2 shows error screen', visible);
  await noGl.page.close();
}

fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({
  channel: opt.channel,
  headless: opt.headless,
  args: ['--disable-backgrounding-occluded-windows', '--window-position=0,0'],
});
console.log(`INFO  ${opt.channel} ${browser.version()} ${opt.headless ? 'headless' : 'headed'}`);
try {
  const { page, problems } = await open(browser);
  await testPerformance(page);
  await testLetterbox(page, 'scene');
  await testInputAndPause(page);
  check(
    '0 console errors/warnings, 0 network requests',
    problems.length === 0,
    problems.join(' | ')
  );
  await testContextLoss(page); // three.js logs the loss itself, so it runs after the console check
  await page.close();
  await testErrorScreen(browser);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
