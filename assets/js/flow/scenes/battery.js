// Scene: one day on the price ribbon, and the battery that lives off it.
// The schedule comes from market.js, so what moves here is the solved plan.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { HOURS_PER_STEP, STEPS, dayPrices, daySchedule, powerAt, socAt } from '../market.js';
import { lerp } from '../math.js';

const HALF_DAY = 5.6; // half the width of the ribbon, matches hourToX() in the shader
const RIBBON_LOW = 0.9;
const RIBBON_HIGH = 4.3;
const BATTERY = { x0: -5.2, x1: 5.0, y0: -4.0, y1: -1.75, z: 1.1 };
const MODULES = 10;
const BASELINE = -0.35;
const BAR = 0.62;

const low = Math.min(...dayPrices);
const high = Math.max(...dayPrices);
const heightOf = (price) => lerp(RIBBON_LOW, RIBBON_HIGH, (price - low) / (high - low));
const xOf = (hour) => (hour / 24 - 0.5) * 2 * HALF_DAY;

// Heights the shader uses for the ribbon, one per quarter-hour plus midnight.
const DAY_HEIGHTS = Float32Array.from({ length: STEPS + 1 }, (_, i) => heightOf(dayPrices[Math.min(STEPS - 1, i)]));

// For a charge level, find when each cycle fills it and when it empties again.
function visits(level) {
  const { soc } = daySchedule;
  const found = [];
  let start = null;
  for (let s = 0; s < STEPS; s++) {
    const hour = (s + 0.5) * HOURS_PER_STEP;
    if (soc[s] <= level && soc[s + 1] > level) start = hour;
    if (soc[s] > level && soc[s + 1] <= level && start !== null) found.push([start, hour]);
  }
  return found;
}

export function battery({ points, lines, faces, random }) {
  const { x0, x1, y0, y1, z } = BATTERY;
  const width = (x1 - x0) / MODULES;

  // Energy: every point is charged in a valley and sold on a peak.
  const stored = Math.floor(points.count * 0.5);
  for (let i = 0; i < stored; i++) {
    const level = (i + 0.5) / stored;
    const options = visits(level);
    const [hourIn, hourOut] = options[Math.floor(random() * options.length)];
    const module = Math.min(MODULES - 1, Math.floor(level * MODULES));
    const x = x0 + (module + 0.12 + 0.76 * (level * MODULES - module)) * width;
    const color = mixColor(ACCENT.blue, LIGHT.surplus, 0.25 + 0.4 * random());
    points.add(
      KIND.CELL, x, lerp(y0 + 0.2, y1 - 0.2, random()), lerp(-z + 0.15, z - 0.15, random()),
      3.4, color, 0.42, hourIn, hourOut, lerp(-0.42, 0.42, random()),
    );
  }

  // The ribbon itself: a flowing band of points between two crisp edges.
  while (points.left > 0) {
    const edge = random() < 0.4;
    points.add(
      KIND.DAY, random() * 24, 0, edge ? (random() < 0.5 ? -0.5 : 0.5) : lerp(-0.5, 0.5, random()),
      3, mixColor(ACCENT.blue, LIGHT.white, 0.35 + 0.4 * random()), edge ? 0.34 : 0.2,
    );
  }
  for (let s = 0; s < STEPS; s++) {
    const [a, b] = [xOf(s * HOURS_PER_STEP), xOf((s + 1) * HOURS_PER_STEP)];
    const [ya, yb] = [DAY_HEIGHTS[s], DAY_HEIGHTS[s + 1]];
    const order = s / STEPS;
    for (const side of [-0.5, 0.5]) {
      lines.add([a, ya, side], [b, yb, side], 3, LIGHT.foam, side > 0 ? 0.95 : 0.5, { order });
    }
    faces.quad([[a, ya, 0.5], [b, yb, 0.5], [b, yb, -0.5], [a, ya, -0.5]], [30, 62, 108], 0.8, { from: RIBBON_LOW });

    // Dispatch bars: charging hangs below the baseline, discharging stands on it.
    const power = daySchedule.power[s];
    if (power !== 0) {
      const middle = (a + b) / 2;
      const color = power > 0 ? LIGHT.surplus : LIGHT.sun;
      lines.add([middle, BASELINE, 0.5], [middle, BASELINE - power * BAR, 0.5], 8, color, 0.95, {
        kind: KIND.DISPATCH, data: [(s + 0.5) * HOURS_PER_STEP, 0, 0, 0],
      });
    }
  }
  lines.add([-HALF_DAY, BASELINE, 0.5], [HALF_DAY, BASELINE, 0.5], 1.6, ACCENT.blue, 0.9);

  // The battery: a case with a terminal and ten modules that light up.
  // Only the back and the floor are solid, so the modules stay visible.
  const [left, right, floor, roof] = [x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12];
  faces.quad([[left, floor, -z], [right, floor, -z], [right, roof, -z], [left, roof, -z]], [10, 26, 54], 0.8, { from: floor });
  faces.quad([[left, floor, z], [right, floor, z], [right, floor, -z], [left, floor, -z]], [14, 34, 66], 0.8);
  lines.box([left, floor, -z], [right, roof, z], 3.6, LIGHT.foam, 0.95, { order: 0.3 });
  const middle = (y0 + y1) / 2;
  lines.box([right, middle - 0.5, -0.45], [right + 0.38, middle + 0.5, 0.45], 3.6, LIGHT.foam, 0.95, { order: 0.7 });
  for (let m = 0; m < MODULES; m++) {
    const from = [x0 + m * width + 0.08, y0 + 0.08, -z + 0.12];
    const to = [x0 + (m + 1) * width - 0.08, y1 - 0.08, z - 0.12];
    const data = [(m + 0.5) / MODULES, 0.22, 0, 0];
    lines.box(from, to, 1.8, LIGHT.surplus, 0.8, { kind: KIND.MODULE, data, order: 0.3 + (0.5 * m) / MODULES });
    faces.quad(
      [[from[0], from[1], from[2]], [to[0], from[1], from[2]], [to[0], to[1], from[2]], [from[0], to[1], from[2]]],
      ACCENT.blue, [0.6, 0.6, 0.3, 0.3],
      { kind: KIND.MODULE, data: [(m + 0.5) / MODULES, 0.12, 0, 0], glow: 1, from: from[1] },
    );
  }

  // The playhead ties the hour on the ribbon to the battery below it.
  lines.add([0, 0, 0.55], [0, y1 + 0.12, 0.55], 2.6, LIGHT.white, 0.9, { kind: KIND.PLAYHEAD, data: [1, 0, 0, 0] });

  return {
    // The hour a point is on the ribbon: its own, or the one at which it is charged.
    side: (pos, data, i) => xOf(Math.floor(pos[i + 3]) === KIND.DAY ? pos[i] : data[i]),
    view: (local, wide) => ({
      eye: [-3.4 + local * 6.8, 2.6 - local * 0.8, 17],
      target: [0, 0.1, 0],
      half: wide ? [7, 5.4] : [6.4, 5.1],
    }),
    glow: { at: [0, -2.4, 0], radius: [9, 5], color: ACCENT.blue, alpha: 0.3 },
    dayAt: (local) => {
      const hour = 24 * local;
      return { hour, power: powerAt(hour), charge: socAt(hour), heights: DAY_HEIGHTS };
    },
    labels: [
      { text: 'Price over one day', at: [xOf(1.6), 4.35, 0], from: 0, to: 1 },
      { text: 'Charge', at: [xOf(12.9), RIBBON_LOW - 0.45, 0.5], from: 0.42, to: 1 },
      { text: 'Discharge', at: [xOf(20.6), RIBBON_HIGH + 0.35, 0.5], from: 0.72, to: 1 },
    ],
  };
}
