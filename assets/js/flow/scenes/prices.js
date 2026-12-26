// Scene: a year of stylised day-ahead prices as a ribbon landscape.
// Hours run from left to right, days from back to front.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { DAYS, priceAt } from '../market.js';

const WIDTH = 13;
const DEPTH = 13;
const PRICE_PER_UNIT = 46;
const RIBBON_EVERY = 7;
const RIBBON_STEPS = 96;
const FLOOR = -2.6;

const xOf = (hour) => (hour / 24 - 0.5) * WIDTH;
const zOf = (day) => (day / (DAYS - 1) - 0.5) * DEPTH;
const yOf = (day, hour) => priceAt(day, hour) / PRICE_PER_UNIT;

const DEEP = [84, 76, 176];
function priceColor(y) {
  if (y < 0) return mixColor(LIGHT.surplus, LIGHT.white, Math.min(0.4, -y * 0.2));
  if (y < 1.6) return mixColor(DEEP, ACCENT.indigo, y / 1.6);
  return mixColor(ACCENT.indigo, LIGHT.sun, Math.min(1, (y - 1.6) / 1.7));
}

export function prices({ points, lines, faces }) {
  for (let i = 0; i < points.count; i++) {
    const slot = (i * DAYS * RIBBON_STEPS) / points.count;
    const day = Math.floor(slot / RIBBON_STEPS);
    const hour = ((slot % RIBBON_STEPS) / RIBBON_STEPS) * 24;
    const y = yOf(day, hour);
    points.add(KIND.YEAR, xOf(hour), y + 0.02, zOf(day), y < 0 ? 4 : 3, priceColor(y), y < 0 ? 0.8 : 0.42, day / DAYS);
  }

  for (let day = 3; day < DAYS; day += RIBBON_EVERY) {
    const z = zOf(day);
    const order = day / DAYS;
    const crest = Array.from({ length: RIBBON_STEPS + 1 }, (_, i) => {
      const hour = Math.min(23.99, (i / RIBBON_STEPS) * 24);
      return [xOf(hour), yOf(day, hour), z];
    });
    for (let i = 1; i < crest.length; i++) {
      const [a, b] = [crest[i - 1], crest[i]];
      const y = (a[1] + b[1]) / 2;
      lines.add(a, b, y < 0 ? 3.6 : 2.5, priceColor(y), y < 0 ? 1 : 0.85, { order });
      // The curtain under a crest hides the ribbons behind it.
      faces.quad(
        [[a[0], FLOOR, z], [b[0], FLOOR, z], [b[0], b[1] - 0.02, z], [a[0], a[1] - 0.02, z]],
        [[14, 12, 32], [14, 12, 32], [34, 30, 72], [34, 30, 72]],
        [0.35, 0.35, 0.94, 0.94],
        { from: FLOOR },
      );
    }
  }

  // The zero line, drawn as a waterline around the landscape.
  const rim = [[-WIDTH / 2, 0], [WIDTH / 2, 0]];
  const zero = { order: 0.5 };
  const front = DEPTH / 2 + 0.25;
  lines.add([rim[0][0] - 0.5, 0, front], [rim[1][0] + 0.5, 0, front], 2.2, LIGHT.surplus, 0.9, zero);
  for (const x of [-WIDTH / 2 - 0.5, WIDTH / 2 + 0.5]) {
    lines.add([x, 0, front], [x, 0, -front], 2.2, LIGHT.surplus, 0.55, zero);
  }
  for (let hour = 0; hour <= 24; hour += 3) {
    lines.add([xOf(hour), 0, front], [xOf(hour), -0.16, front], 2.2, LIGHT.surplus, 0.9, zero);
  }

  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [-4.5 + local * 9.5, 9.5 + local * 1.5, 17.5 - local * 2],
      target: [0, 0.7, 0],
      half: wide ? [11, 6.4] : [8.1, 6],
    }),
    glow: { at: [0, 0, -2], radius: [11, 7], color: ACCENT.indigo, alpha: 0.26 },
    labels: [
      { text: 'Evening peak', at: [xOf(19.3), 5.6, zOf(0)], points: [xOf(19.3), yOf(3, 19.3), zOf(3)], from: 0, to: 1 },
      { text: 'Midday solar dip', at: [xOf(12.4), 5.2, zOf(100)], points: [xOf(13), yOf(100, 13), zOf(100)], from: 0, to: 1 },
      { text: 'Below zero', at: [xOf(5), 5.2, zOf(0)], points: [xOf(13.2), yOf(180, 13.2), zOf(180)], color: LIGHT.surplus, from: 0, to: 1 },
      { text: '00:00', at: [xOf(0), -0.5, front], from: 0, to: 1, small: true },
      { text: '24:00', at: [xOf(24), -0.5, front], from: 0, to: 1, small: true },
    ],
  };
}
