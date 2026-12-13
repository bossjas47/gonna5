// Headless smoke test: node tools/smoke.mjs <url>. Fails on any page error; saves smoke.png.
import { createRequire } from 'node:module';

// works with a local devDependency or a globally installed playwright
const { chromium } = createRequire(import.meta.url)('playwright');

const browser = await chromium.launch();
const [vw, vh] = (process.env.SMOKE_SIZE ?? '1280x720').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(process.argv[2] ?? 'http://localhost:5173/');
await page.waitForFunction(() => window.game?.isRunning, null, { timeout: 15000 });
await page.waitForTimeout(1000);
await page.click('[data-speed="5"]');
await page.waitForTimeout(Number(process.env.SMOKE_WAIT ?? 4000));
const state = await page.evaluate(() => ({
  renderer: window.game.config.renderType === 2 ? 'webgl' : 'canvas',
  scenes: window.game.scene.getScenes(true).map((s) => s.sys.settings.key),
  panelOpen: !document.querySelector('.panel')?.hidden,
  day: document.querySelector('[data-day]')?.textContent,
}));
await page.screenshot({ path: process.env.SMOKE_OUT ?? 'smoke.png' });
await browser.close();
console.log(JSON.stringify({ ...state, errors }, null, 2));
process.exit(errors.length ? 1 : 0);
