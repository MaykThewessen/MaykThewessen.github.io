// Scenes of the renewables page: a solar field with turbines behind it, first
// early in the morning, then through one whole day while its generation is
// drawn above it. The weather and the output are invented.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { gauss, lerp, smooth } from '../math.js';
import { rest } from './rest.js';
import { addTurbine } from './sea.js';

// The same way of the sun as sunPath() in the shader.
const SUNRISE = 6;
const SUNSET = 20;
const sunPath = (hour) => {
  const a = Math.min(1, Math.max(0, (hour - SUNRISE) / (SUNSET - SUNRISE)));
  return [2 * a - 1, Math.sin(a * Math.PI)];
};

const TABLE = { width: 3.5, depth: 1.75, low: 0.55, high: 1.35 };
const AISLE = 0.45;
const ROWS = [5.2, 1.8, -1.8, -5.6, -9.8, -14.6, -20];
const GLASS = [[14, 26, 48], [14, 26, 48], [30, 50, 84], [30, 50, 84]];

const NEAR_TURBINES = [
  [-7.5, -24, 8.6], [3.5, -30, 8.6], [12.5, -25, 8.6], [21, -34, 8.6], [-17, -36, 8.6], [-2.5, -44, 8.6], [31, -46, 8.6],
];
// Low on the horizon, under the chart, and one beside it.
const FAR_TURBINES = [[11.5, -17, 7.4], [-22, -52, 5], [-13, -56, 5], [-5, -52, 5], [4, -56, 5], [12, -52, 5], [21, -56, 5], [30, -52, 5]];

const TRAIL = 24;

// span: the first hour of the scene and the hours that pass while it is read.
function landscape({ points, lines, faces, random }, { span, sun, turbines, share = 1 }) {
  const total = points.count * share;
  faces.quad([[-90, -0.02, 16], [90, -0.02, 16], [90, -0.02, -60], [-90, -0.02, -60]],
    [[10, 20, 16], [10, 20, 16], [34, 40, 26], [34, 40, 26]], 0.96);

  const pitch = TABLE.width + AISLE;
  const tables = ROWS.flatMap((z) => {
    const reach = Math.ceil((9 + (12 - z) * 0.75) / pitch);
    return Array.from({ length: 2 * reach + 1 }, (_, i) => [(i - reach) * pitch, z]);
  });
  const cells = Math.floor((total * 0.42) / tables.length);
  for (const [x, z] of tables) {
    const [x0, x1] = [x - TABLE.width / 2, x + TABLE.width / 2];
    const [front, back] = [[z + TABLE.depth / 2, TABLE.low], [z - TABLE.depth / 2, TABLE.high]];
    const at = (u, v) => [lerp(x0, x1, u), lerp(front[1], back[1], v), lerp(front[0], back[0], v)];
    const far = smooth(8, -24, z);
    const day = { kind: KIND.PANEL, data: [...span, 0, 0], order: far * 0.5 + 0.3 * random() };
    faces.quad([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], GLASS, 0.98, { from: 0 });
    // The sky in the glass, as bright as the sun is high.
    faces.quad([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], ACCENT.blue, [0.10, 0.10, 0.42, 0.42], { ...day, glow: 1, from: 0 });
    lines.path([at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], 3, LIGHT.foam, 0.8 - 0.4 * far, { order: day.order });
    if (far < 0.8) {
      for (let c = 1; c < 6; c++) lines.add(at(c / 6, 0), at(c / 6, 1), 1.4, LIGHT.foam, 0.42 * (1 - far), { order: day.order });
      lines.add(at(0, 0.5), at(1, 0.5), 1.4, LIGHT.foam, 0.42 * (1 - far), { order: day.order });
      for (const u of [0.18, 0.82]) {
        const [px, py, pz] = at(u, 0.5);
        lines.add([px, 0, pz], [px, py, pz], 6, ACCENT.slate, 0.7, { order: day.order });
      }
    }
    for (let i = 0; i < cells; i++) {
      // Points sit on the crossings of the cells, twelve by six.
      const [u, v] = [(Math.floor(random() * 24) + 0.5) / 24, (Math.floor(random() * 12) + 0.5) / 12];
      const [px, py, pz] = at(u, v);
      points.add(KIND.PANEL, px, py + 0.02, pz, 1.7 + far * 2.6, mixColor(LIGHT.sun, LIGHT.foam, 0.6 * random()), 0.62, ...span, random());
    }
  }

  // The sun: the densest packing of equal points.
  const disc = Math.floor(total * 0.11);
  for (let i = 0; i < disc; i++) {
    const r = Math.sqrt((i + 0.5) / disc);
    const a = i * 2.39996323;
    points.add(
      KIND.SUN, sun.at[0] + Math.cos(a) * r * sun.radius, sun.at[1] + Math.sin(a) * r * sun.radius, sun.at[2],
      sun.dot, mixColor(LIGHT.sun, ACCENT.orange, r * 0.6), sun.alpha * (1 - 0.35 * r), ...span, ...sun.reach,
    );
  }

  turbines.forEach(([x, z, hub], i) => {
    const distance = smooth(-20, -60, z);
    addTurbine({ lines }, x, 0, z, hub, {
      color: mixColor(LIGHT.white, ACCENT.gold, 0.2 + 0.4 * distance), alpha: 0.95 - 0.5 * distance, phase: i * 1.7, order: i / turbines.length,
    });
  });

  // Wind over the field, and grass between the rows.
  for (let g = 0; g < (total * 0.24) / TRAIL; g++) {
    const z = lerp(-34, 2, random());
    const depth = 16 - z;
    const [x, y] = [(random() - 0.4) * depth * 1.6, 2.4 + random() * depth * 0.34];
    const [speed, phase, wobble] = [0.035 + random() * 0.035, random(), random() * 0.8 + x * 0.05];
    const strength = 0.25 + 0.5 * random();
    for (let i = 0; i < TRAIL; i++) {
      const back = i / TRAIL;
      points.add(KIND.WIND, x, y, z, 1.6 + depth * 0.05, LIGHT.foam, strength * (1 - back) ** 1.4, depth * 1.5, speed, phase - back * 0.075 + 1, wobble);
    }
  }
  for (let i = 0; i < total * 0.23; i++) {
    const depth = random() ** 1.5;
    const z = lerp(9, -55, depth);
    const x = lerp(-1, 1, random()) * ((14 - z) * 0.9 + 8);
    points.add(KIND.WAVE, x, random() * 0.25, z, 2.2 + depth * 5, mixColor(ACCENT.green, ACCENT.gold, random() * 0.7), 0.3 + 0.25 * depth, 0, 0.12);
  }
}

function sunGlow(span, sun, light) {
  return (local) => {
    const [across, up] = sunPath(span[0] + span[1] * local);
    return {
      at: [sun.at[0] + across * sun.reach[0], sun.at[1] + up * sun.reach[1], sun.at[2]],
      radius: light.radius, color: mixColor(ACCENT.orange, ACCENT.gold, smooth(0, 0.7, up)), alpha: light.alpha,
    };
  };
}

// ---- hero: early light over the field -----------------------------------

const MORNING = [7.3, 1.6];
const LOW_SUN = { at: [31, -2, -58], reach: [26, 17], radius: 6, dot: 10, alpha: 0.85 };

export function field(writers) {
  landscape(writers, { span: MORNING, sun: LOW_SUN, turbines: NEAR_TURBINES });
  return {
    side: (pos, data, i) => pos[i] / (18 - pos[i + 2]),
    rise: (pos, data, i) => (pos[i + 1] - 2) / (18 - pos[i + 2]),
    view: (local, wide) => ({
      eye: [wide ? -5.5 : -2, 3.1 + local * 1.8, 13.5 - local],
      target: [wide ? -0.5 : 0.5, wide ? 3.6 : 4.6, -10],
      half: [0, wide ? 11.5 : 15],
      full: true,
    }),
    glowAt: sunGlow(MORNING, LOW_SUN, { radius: [46, 24], alpha: 0.6 }),
    labels: [],
  };
}

// ---- one day: sun and wind fill the hours --------------------------------

const WHOLE_DAY = [4, 27]; // midnight comes before the sunrise of the page
const CHART = { half: 6.4, y: 5.4, z: -6 };
const HIGH_SUN = { at: [0, CHART.y + 0.6, CHART.z - 0.5], reach: [CHART.half * (SUNSET - SUNRISE) / 24, 4.2], radius: 0.72, dot: 2.6, alpha: 0.6 };
const STEPS = 96;

const xOf = (hour) => (hour / 24 - 0.5) * 2 * CHART.half;
const solarAt = (hour) => 2.35 * sunPath(hour)[1] ** 1.5;
const windAt = (hour) => 0.95 + 0.32 * Math.sin(hour * 0.42 + 2.2) + 0.12 * Math.sin(hour * 1.7) - 0.25 * gauss(hour, 13, 3);

export function day(writers) {
  const { points, lines, random } = writers;
  const total = points.count;
  landscape(writers, { span: WHOLE_DAY, sun: HIGH_SUN, turbines: FAR_TURBINES, share: 0.72 });

  const { half, y, z } = CHART;
  const width = (2 * half) / STEPS;
  for (let s = 0; s < STEPS; s++) {
    const hour = ((s + 0.5) * 24) / STEPS;
    const [solar, wind] = [solarAt(hour), windAt(hour)];
    const options = { kind: KIND.HOURLY, data: [...WHOLE_DAY, hour, 0], order: s / STEPS };
    const bar = width * 62;
    // Wind blows day and night, so it carries the stack.
    lines.add([xOf(hour), y, z], [xOf(hour), y + wind, z], bar, LIGHT.surplus, 0.85, options);
    if (solar > 0.02) lines.add([xOf(hour), y + wind + 0.05, z], [xOf(hour), y + wind + 0.05 + solar, z], bar, LIGHT.sun, 0.9, options);
    const share = (total * 0.28 * (solar + wind)) / 190;
    for (let i = 0; i < share; i++) {
      const up = random() * (solar + wind);
      points.add(
        KIND.HOURLY, xOf(hour) + (random() - 0.5) * width, y + up, z + 0.12, 2.4,
        up < wind ? mixColor(LIGHT.surplus, LIGHT.white, 0.5) : mixColor(LIGHT.sun, LIGHT.white, 0.5), 0.5, ...WHOLE_DAY, hour,
      );
    }
  }
  lines.add([-half, y - 0.06, z], [half, y - 0.06, z], 1.6, LIGHT.foam, 0.8);
  for (const hour of [0, 6, 12, 18, 24]) lines.add([xOf(hour), y - 0.06, z], [xOf(hour), y - 0.22, z], 1.6, LIGHT.foam, 0.8);

  return {
    side: (pos, data, i) => pos[i] / (18 - pos[i + 2]),
    rise: (pos, data, i) => (pos[i + 1] - 2) / (18 - pos[i + 2]),
    view: (local, wide) => ({
      eye: [-5 + local * 9, 5.2, 14.5],
      target: [0, wide ? 5.2 : 5.4, -5],
      half: wide ? [7.6, 6.2] : [7.2, 5.8],
    }),
    glowAt: sunGlow(WHOLE_DAY, HIGH_SUN, { radius: [11, 7], alpha: 0.42 }),
    maxPoint: 14,
    labels: [
      { text: 'Sun', at: [xOf(19), y + 2.3, z], from: 0.5, to: 1 },
      { text: 'Wind', at: [xOf(2.2), y + 1.75, z], from: 0, to: 1 },
      { text: '6:00', at: [xOf(6), y - 0.62, z], from: 0, to: 1, small: true },
      { text: '12:00', at: [xOf(12), y - 0.62, z], from: 0, to: 1, small: true },
      { text: '18:00', at: [xOf(18), y - 0.62, z], from: 0, to: 1, small: true },
    ],
  };
}

export const SCENES = { field, day, rest };
