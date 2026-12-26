// Photograph single moments: node shoot.mjs out.png "query" [w] [h]
import { chromium } from 'playwright-core'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import { writeFileSync } from 'node:fs';
const root = import.meta.dirname; const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.css': 'text/css' };
export async function studio({ scale = 1 } = {}) {
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--hide-scrollbars'] });
  const page = await browser.newPage({ viewport: { width: Math.round(1920 * scale), height: Math.round(1080 * scale) } });
  page.on('console', (m) => { if (!/THREE\.(WebGLShadowMap|Clock)|GPU stall/.test(m.text())) console.log('[page]', m.text().slice(0, 600)); }); page.on('pageerror', (e) => console.log('[error]', e.stack?.slice(0, 700) ?? e.message));
  await page.route('http://film/**', async (r) => { const p = decodeURIComponent(new URL(r.request().url()).pathname); try { await r.fulfill({ body: await readFile(join(root, p)), contentType: TYPE[extname(p)] ?? 'application/octet-stream' }); } catch { await r.fulfill({ status: 404, body: '' }); } });
  const cdp = await page.context().newCDPSession(page);
  return { browser, page, async open(query = '') { await page.goto(`http://film/film.html?${query}&k=${scale}`); await page.waitForFunction(() => window.film?.ready, null, { timeout: 60000 }); }, async grab(quality = 95) { const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true }); return Buffer.from(data, 'base64'); } };
}
if (process.argv[1] === import.meta.filename) {
  const s = await studio(); await s.open(process.argv[3] ?? '');
  for (const spec of process.argv.slice(4)) { const [name, js] = spec.split('::'); const t0 = Date.now(); await s.page.evaluate((c) => (0, eval)(c), js); writeFileSync(join(process.argv[2], `${name}.jpg`), await s.grab(92)); console.log(name, Date.now() - t0 + 'ms'); }
  await s.browser.close();
}
