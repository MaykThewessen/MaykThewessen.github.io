// Photograph every scene for readers without the moving picture.
//
//   python3 -m http.server 8000 &
//   npm install --no-save playwright-core
//   node tools/capture_stills.mjs http://localhost:8000/ assets/img/scenes
//
// Writes PNG files. Convert them with: cwebp -q 80 sea.png -o sea.webp

import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(`${process.cwd()}/`)('playwright-core');
const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

// Per page: the share of each scene at which its picture says most.
const MOMENTS = {
  '': { sea: 0, network: 0.55, prices: 0.45, battery: 0.6, revenue: 0.4, curves: 0.5, site: 0.4, pylons: 0.3 },
  'power-electronics.html': { board: 0, converter: 0.1, charger: 0.1, racer: 0.3 },
  'renewables.html': { field: 0, day: 0.75 },
};

// The page blends the stills with "screen", so black becomes transparent.
const BLACK_ROOM = `
  html { background: #000 !important; }
  .scene::before, .hold::before, .dawn::before { background: #000 !important; }
  main, .topbar, .rail { opacity: 0 !important; }`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [path, moments] of Object.entries(MOMENTS)) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  await page.goto(url + path);
  await page.addStyleTag({ content: BLACK_ROOM });
  // Without text to protect, the picture keeps its full brightness.
  await page.evaluate(() => document.querySelectorAll('[data-quiet]').forEach((block) => {
    block.style.height = `${block.offsetHeight}px`;
    block.style.width = 0;
    block.style.overflow = 'hidden';
  }));
  await page.waitForTimeout(3500);
  for (const [name, share] of Object.entries(moments)) {
    await page.evaluate(([scene, at]) => {
      const box = document.querySelector(`[data-scene="${scene}"]`).getBoundingClientRect();
      scrollTo(0, scrollY + box.top + at * (box.height - innerHeight * 1.9));
    }, [name, share]);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
  await page.close();
}
await browser.close();
