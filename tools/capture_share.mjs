// Make the 1200 x 630 pictures that show up when somebody shares a link.
//
//   python3 -m http.server 8000 &
//   npm install --no-save playwright-core
//   node tools/capture_share.mjs http://localhost:8000/ assets/img/share

import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(`${process.cwd()}/`)('playwright-core');
const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const PAGES = { home: '', 'power-electronics': 'power-electronics.html', renewables: 'renewables.html', photography: 'photography.html' };

// The first screen of the page, reduced to its title and one line.
const CARD = `
  .topbar, .cue, .hero .lede + p, .place { display: none !important; }
  .hero .copy { padding-top: 64px !important; }
  .hero h1 { font-size: var(--card-size) !important; }
  .hero .lede { font-size: 33px !important; margin-top: 34px !important; max-width: 17em !important; }
  .card-name { margin-top: 30px; font-size: 26px; }
  .card-portrait { position: fixed; right: 0; bottom: 0; width: 224px; height: 280px; }`;

// sRGB, or the files would carry the colour profile of this computer's screen.
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
for (const [name, path] of Object.entries(PAGES)) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'dark' });
  await page.goto(url + path);
  await page.addStyleTag({ content: CARD });
  await page.evaluate((home) => {
    document.body.style.setProperty('--card-size', home ? '176px' : '132px');
    if (home) {
      const portrait = new Image();
      portrait.src = document.querySelector('.avatar').src;
      portrait.className = 'card-portrait';
      document.body.append(portrait);
    } else {
      const owner = document.createElement('p');
      owner.className = 'card-name';
      owner.textContent = 'Mayk Thewessen';
      document.querySelector('.hero .copy').append(owner);
    }
  }, name === 'home');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 84 });
  await page.close();
}
await browser.close();
