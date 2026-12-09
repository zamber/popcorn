/**
 * Headless end-to-end run: builds the app, serves dist/, drives it in
 * Chromium with ?demo=1 (synthetic pops through the real audio graph),
 * clicks the kernel, and asserts the state machine reaches 'victory'
 * with the expected pop count, that victory persists until the next tap,
 * and that the tap starts a fresh round. Screenshots land in docs/shots/.
 *
 *   npm run build && npm run e2e
 */
import { execSync, spawn } from 'node:child_process';
import { readdirSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { get } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = join(ROOT, 'docs/shots');
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

interface PopState {
  state: string;
  popCount: number;
  source: string | null;
  settings: Record<string, unknown>;
  theme: string;
  scene: { ok: boolean };
}

function findChromium(): string {
  if (process.env.POP_CHROMIUM) return process.env.POP_CHROMIUM;
  const cache = join(homedir(), '.cache/ms-playwright');
  const shells = readdirSync(cache)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse();
  for (const s of shells) {
    // old layout (<=1.5x) and new layout (playwright >=1.55) side by side
    for (const rel of ['chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell']) {
      const p = join(cache, s, rel);
      if (existsSync(p)) return p;
    }
  }
  // full chromium builds also work
  const full = readdirSync(cache)
    .filter((d) => d.startsWith('chromium-'))
    .sort()
    .reverse();
  for (const s of full) {
    for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome']) {
      const p = join(cache, s, rel);
      if (existsSync(p)) return p;
    }
  }
  throw new Error('no cached chromium found in ~/.cache/ms-playwright — run `npx playwright install chromium`');
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
}

async function waitState(page: import('playwright-core').Page, want: string, timeout: number): Promise<PopState> {
  await page.waitForFunction(
    (w) => (window as unknown as { __pop: PopState }).__pop?.state === w,
    want,
    { timeout },
  );
  return page.evaluate(() => (window as unknown as { __pop: PopState }).__pop);
}

/** Poll until the preview server answers on 127.0.0.1 (vite binds ::1 only without --host). */
function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else retry();
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
      function retry(): void {
        if (Date.now() > deadline) reject(new Error(`server at ${url} not ready within ${timeoutMs}ms`));
        else setTimeout(attempt, 200);
      }
    };
    attempt();
  });
}

async function main(): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  console.log('[e2e] build');
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

  console.log('[e2e] serve dist/');
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  server.on('exit', (code) => {
    if (code !== null && code !== 0 && code !== 143) console.error(`[e2e] preview server exited early: ${code}`);
  });
  await waitForServer(`${BASE}/`, 20000);

  const executablePath = findChromium();
  console.log('[e2e] chromium:', executablePath);
  const browser: Browser = await chromium.launch({
    executablePath,
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--enable-unsafe-swiftshader', // software WebGL in headless
    ],
  });

  try {
    // --- dark theme, demo source ---
    const ctx = await browser.newContext({ viewport: { width: 900, height: 700 }, colorScheme: 'dark' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[e2e] pageerror:', e.message));
    await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => (window as unknown as { __pop?: PopState }).__pop, null, { timeout: 10000 });
    let st = await waitState(page, 'idle', 5000);
    assert(st.source === null, 'no source before first tap');
    assert(st.theme === 'dark', 'dark theme resolved from prefers-color-scheme');
    assert(st.scene?.ok === true, '3D renderer produced frames (WebGL ok)');
    await page.screenshot({ path: join(SHOTS, '01-idle-dark.png') });

    await page.mouse.click(450, 350);
    st = await waitState(page, 'listening', 8000);
    assert(st.source === 'demo', 'demo source active after tap');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(SHOTS, '02-listening-dark.png') });

    st = await waitState(page, 'victory', 45000);
    assert(st.popCount >= 5, `expected >=5 pops, got ${st.popCount}`);
    console.log(`[e2e] victory after ${st.popCount} pops`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(SHOTS, '03-victory-dark.png') });

    // victory persists until the user taps
    await page.waitForTimeout(4000);
    st = await page.evaluate(() => (window as unknown as { __pop: PopState }).__pop);
    assert(st.state === 'victory', `victory should persist until tap, got ${st.state}`);

    // tap dismisses the box and starts a fresh round
    await page.mouse.click(450, 350);
    st = await waitState(page, 'listening', 8000);
    assert(st.popCount === 0, `new session should reset popCount, got ${st.popCount}`);
    await page.screenshot({ path: join(SHOTS, '04-restarted.png') });

    // --- settings persist across reload ---
    await page.evaluate(() => {
      localStorage.setItem('pop.settings.v1', JSON.stringify({ gapSec: 2, sensitivity: 85, kernelPct: 30, theme: 'light' }));
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => (window as unknown as { __pop?: PopState }).__pop, null, { timeout: 10000 });
    st = await page.evaluate(() => (window as unknown as { __pop: PopState }).__pop);
    assert(st.settings.gapSec === 2 && st.settings.sensitivity === 85 && st.settings.kernelPct === 30, 'settings persisted');
    assert(st.theme === 'light', 'explicit light theme overrides dark colorScheme');
    await ctx.close();

    // --- light theme run ---
    const ctx2 = await browser.newContext({ viewport: { width: 900, height: 700 }, colorScheme: 'light' });
    const page2 = await ctx2.newPage();
    await page2.goto(`${BASE}/?demo=1`, { waitUntil: 'load' });
    await page2.waitForFunction(() => (window as unknown as { __pop?: PopState }).__pop, null, { timeout: 10000 });
    st = await page2.evaluate(() => (window as unknown as { __pop: PopState }).__pop);
    assert(st.theme === 'light', 'light theme resolved');
    await page2.screenshot({ path: join(SHOTS, '05-idle-light.png') });
    await page2.mouse.click(450, 350);
    await waitState(page2, 'listening', 8000);
    await page2.waitForTimeout(2500);
    await page2.screenshot({ path: join(SHOTS, '06-listening-light.png') });
    st = await waitState(page2, 'victory', 45000);
    assert(st.popCount >= 5, `light run pops: ${st.popCount}`);
    await page2.waitForTimeout(600);
    await page2.screenshot({ path: join(SHOTS, '07-victory-light.png') });
    await page2.waitForTimeout(4000);
    st = await page2.evaluate(() => (window as unknown as { __pop: PopState }).__pop);
    assert(st.state === 'victory', 'light run: victory persists until tap');
    await ctx2.close();

    console.log('[e2e] PASS');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => {
  console.error('[e2e] FAIL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
