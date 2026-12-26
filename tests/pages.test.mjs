// The pages are written by hand, so this checks what a build step would:
// links, anchors, files, structured data and the sitemap.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../', import.meta.url);
const SITE = 'https://maykthewessen.github.io/';
const PAGES = ['index.html', 'power-electronics.html', 'renewables.html', 'photography.html'];
const read = (name) => readFileSync(new URL(name, ROOT), 'utf8');
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const idsOf = (name) => all(read(name), /\sid="([^"]+)"/g);
const exists = (path) => existsSync(new URL(path, ROOT));

for (const page of [...PAGES, '404.html']) {
  const html = read(page);

  test(`${page}: links and files resolve`, () => {
    for (const href of all(html, /\shref="([^"]+)"/g)) {
      if (/^(https?|mailto|data):/.test(href)) continue;
      const [path, anchor] = href.replace(/^\//, '').split('#');
      const target = path === '' ? (href.startsWith('#') ? page : 'index.html') : path;
      assert.ok(exists(target), href);
      if (anchor) assert.ok(idsOf(target).includes(anchor), href);
    }
    const sources = [...all(html, /\ssrc="([^"]+)"/g), ...all(html, /srcset="([^"]+)"/g).flatMap((set) => set.split(',').map((part) => part.trim().split(' ')[0]))];
    for (const source of sources) assert.ok(exists(source), source);
  });

  test(`${page}: one h1, unique ids, a name for every picture`, () => {
    assert.equal(all(html, /<(h1)[\s>]/g).length, 1);
    const ids = idsOf(page);
    assert.equal(new Set(ids).size, ids.length);
    for (const [image] of html.matchAll(/<img[^>]*>/g)) assert.match(image, /\salt="/);
  });
}

for (const page of PAGES) {
  test(`${page}: search data agrees with the page`, () => {
    const html = read(page);
    const address = SITE + (page === 'index.html' ? '' : page);
    assert.deepEqual(all(html, /rel="canonical" href="([^"]+)"/g), [address]);
    assert.ok(read('sitemap.xml').includes(`<loc>${address}</loc>`));
    const [picture] = all(html, /og:image" content="([^"]+)"/g);
    assert.ok(exists(picture.replace(SITE, '')), picture);
    const graph = JSON.parse(all(html, /ld\+json">([\s\S]*?)<\/script>/g)[0])['@graph'];
    const ids = new Set(graph.map((node) => node['@id']));
    if (page !== 'index.html') {
      const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
      assert.deepEqual(crumbs.map(({ item }) => item), [SITE, address]);
    }
    assert.ok(ids.has(address) && ids.has(`${SITE}#person`));
  });
}

test('script and style sheets agree on when the picture stands above the text', () => {
  const [query] = all(read('assets/js/flow/engine.js'), /const STACKED = '([^']+)'/g);
  for (const sheet of ['assets/css/flow.css', 'assets/css/home.css']) assert.ok(read(sheet).includes(`@media ${query} {`), sheet);
});
