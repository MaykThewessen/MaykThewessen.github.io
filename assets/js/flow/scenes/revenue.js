// Scene: the energy splits into the five markets of the revenue stack.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { lerp, smooth } from '../math.js';

// Heights are drawn for legibility and say nothing about real revenue.
const MARKETS = [
  { name: 'Imbalance', color: ACCENT.orange, height: 1.35 },
  { name: 'aFRR', color: ACCENT.amber, height: 1.55 },
  { name: 'FCR', color: ACCENT.indigo, height: 1.05 },
  { name: 'Intraday', color: ACCENT.blue, height: 1.35 },
  { name: 'Day-ahead', color: ACCENT.teal, height: 1.75 },
];
const GAP = 0.2;
const SOURCE = { x0: -6.4, x1: -4.7, half: 1.0, z: 0.7 };
const SLAB = { x0: 2.3, x1: 4.3, z: 0.95 };
const STEPS = 36;

export function revenue({ points, lines, faces, random }) {
  const total = MARKETS.reduce((sum, m) => sum + m.height, 0) + GAP * (MARKETS.length - 1);
  const lane = (2 * SOURCE.half) / MARKETS.length;
  let base = -total / 2;
  const labels = [];

  MARKETS.forEach(({ name, color, height }, index) => {
    const from = -SOURCE.half + (index + 0.5) * lane;
    const to = base + height / 2;
    const order = index / MARKETS.length;
    const centre = (t) => lerp(from, to, smooth(0.06, 0.94, t));
    const half = (t) => lerp(lane * 0.42, height * 0.44, smooth(0.06, 0.94, t));
    const x = (t) => lerp(SOURCE.x1, SLAB.x0, t);

    for (let s = 0; s < STEPS; s++) {
      const [t, u] = [s / STEPS, (s + 1) / STEPS];
      for (const edge of [-1, 1]) {
        lines.add(
          [x(t), centre(t) + edge * half(t), 0], [x(u), centre(u) + edge * half(u), 0],
          2.4, color, 0.85, { order: t },
        );
      }
      faces.quad(
        [[x(t), centre(t) - half(t), 0], [x(u), centre(u) - half(u), 0], [x(u), centre(u) + half(u), 0], [x(t), centre(t) + half(t), 0]],
        color, 0.16, { glow: 1, from: centre(t) },
      );
    }

    // Slab in the stack.
    const [low, high] = [[SLAB.x0, base, -SLAB.z], [SLAB.x1, base + height, SLAB.z]];
    faces.box(low, high, color.map((v) => v * 0.3), 0.9, { from: base });
    lines.box(low, high, 3, mixColor(color, LIGHT.white, 0.3), 0.95, { order: 0.5 + order * 0.5 });

    const share = height / total;
    const flowing = points.count * 0.62 * share;
    for (let i = 0; i < flowing; i++) {
      const spread = (random() - 0.5) * 1.9;
      points.add(
        KIND.LANE, random(), from + spread * lane * 0.42, to + spread * height * 0.44, 3.6,
        mixColor(color, LIGHT.white, random() * 0.45), 0.62,
        (random() - 0.5) * 0.3, 0.05 + random() * 0.05, SOURCE.x1, SLAB.x0,
      );
    }
    // Faces of the slab, filled with settled points.
    const pitch = Math.sqrt(((SLAB.x1 - SLAB.x0) * (height + 2 * SLAB.z)) / (points.count * 0.36 * share));
    const settle = (x, y, z) =>
      points.add(KIND.STILL, x, y, z, 2.8, mixColor(color, LIGHT.white, 0.35 * random()), 0.3 + 0.35 * random());
    for (let x = SLAB.x0 + pitch / 2; x < SLAB.x1; x += pitch) {
      for (let y = pitch / 2; y < height; y += pitch) settle(x, base + y, SLAB.z + 0.01);
      for (let z = pitch / 2; z < 2 * SLAB.z; z += pitch) settle(x, base + height + 0.01, SLAB.z - z);
    }

    labels.push({ text: name, at: [SLAB.x1 + 0.25, to, SLAB.z], from: 0, to: 1, align: 'right' });
    base += height + GAP;
  });

  // The battery the energy comes from.
  const { x0, x1, half, z } = SOURCE;
  faces.box([x0, -half - 0.1, -z], [x1, half + 0.1, z], [10, 30, 36], 0.85, { from: -half - 0.1 });
  lines.box([x0, -half - 0.1, -z], [x1, half + 0.1, z], 3, LIGHT.foam, 0.95);
  for (let m = 1; m < 4; m++) {
    const x = lerp(x0, x1, m / 4);
    lines.add([x, -half - 0.1, z], [x, half + 0.1, z], 2, LIGHT.surplus, 0.7);
  }

  return {
    side: (pos, data, i) => (Math.floor(pos[i + 3]) === KIND.LANE ? lerp(SOURCE.x1, SLAB.x0, pos[i]) : pos[i]),
    view: (local, wide) => ({
      eye: [-6 + local * 7, 3.6 - local * 1.6, 18],
      target: [wide ? 0 : 0.1, 0, 0],
      half: wide ? [7.4, 5.1] : [7, 5],
    }),
    glow: { at: [3.2, 0, 0], radius: [8, 7], color: ACCENT.teal, alpha: 0.24 },
    labels,
  };
}
