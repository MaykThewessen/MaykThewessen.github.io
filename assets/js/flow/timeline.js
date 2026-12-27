// Turns the scroll position into "which two scenes, and how far between".

import { clamp } from './math.js';

// The change from one scene to the next runs while the next section scrolls
// in, as shares of the viewport height before it reaches the top.
const MORPH_START = 0.92;
const MORPH_END = 0.06;

// The main colour behind a scene, as red, green and blue from 0 to 1.
function nightOf(element) {
  const hex = getComputedStyle(element).getPropertyValue('--here').trim();
  return [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) || 0) / 255);
}

export function measure(sections) {
  const top = window.scrollY;
  return sections.map((element) => {
    const box = element.getBoundingClientRect();
    return { name: element.dataset.scene, top: box.top + top, bottom: box.bottom + top, night: nightOf(element) };
  });
}

export function locate(stops, y, height) {
  const startOf = (i) => (i === 0 ? stops[0].top : stops[i].top - MORPH_END * height);
  const endOf = (i) => (i + 1 < stops.length ? stops[i + 1].top - MORPH_START * height : stops[i].bottom - height);
  const local = (i) => clamp((y - startOf(i)) / Math.max(1, endOf(i) - startOf(i)));

  let from = 0;
  while (from + 1 < stops.length && y >= startOf(from + 1)) from++;
  const to = Math.min(from + 1, stops.length - 1);
  const mix = to === from ? 0 : clamp((y - endOf(from)) / Math.max(1, startOf(to) - endOf(from)));
  return { from, to, mix, localFrom: local(from), localTo: local(to) };
}
