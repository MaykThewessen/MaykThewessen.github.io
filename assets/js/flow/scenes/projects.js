// Scenes behind the three projects: a set of forward curves, a battery site
// and a row of pylons.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { gauss, lerp } from '../math.js';

// ---- Birdcurve: one hourly curve per price zone ------------------------

const ZONES = [
  { z: 3.4, base: 0, color: LIGHT.sun, alpha: 1 },
  { z: 0.6, base: 0.5, color: ACCENT.amber, alpha: 0.8 },
  { z: -2.2, base: 1.0, color: ACCENT.orange, alpha: 0.7 },
  { z: -5.0, base: 1.5, color: ACCENT.gold, alpha: 0.55 },
  { z: -7.8, base: 2.0, color: ACCENT.amber, alpha: 0.4 },
];
const RIBBON = { half: 0.72, reach: 14, step: 0.085 };

export function curves({ points, lines, faces, random }) {
  ZONES.forEach(({ z, base, color, alpha }, zone) => {
    const data = [zone, 0, 0, 0];
    const options = { kind: KIND.ZONE, data, order: zone / ZONES.length };
    for (let x = -RIBBON.reach; x < RIBBON.reach; x += RIBBON.step) {
      const next = x + RIBBON.step;
      lines.add([x, base, z + RIBBON.half], [next, base, z + RIBBON.half], 3.6, color, alpha, options);
      lines.add([x, base, z - RIBBON.half], [next, base, z - RIBBON.half], 2, color, alpha * 0.55, options);
      faces.quad(
        [[x, base, z + RIBBON.half], [next, base, z + RIBBON.half], [next, base, z - RIBBON.half], [x, base, z - RIBBON.half]],
        [color.map((v) => v * 0.34), color.map((v) => v * 0.34), color.map((v) => v * 0.13), color.map((v) => v * 0.13)],
        0.9, { kind: KIND.ZONE, data },
      );
    }
    const share = (0.34 - zone * 0.045) / 1.25;
    for (let i = 0; i < points.count * share; i++) {
      points.add(
        KIND.ZONE, lerp(-15, 15, random()), base + 0.02, z + lerp(-1, 1, random()) * RIBBON.half,
        3.3, mixColor(color, LIGHT.white, random() * 0.5), 0.6 * alpha, zone, 0, 0, 0.25 + random() * 0.5,
      );
    }
  });
  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [-9 + local * 5, 6.2 - local * 1.2, 13.5],
      target: [wide ? 0.5 : 0, -0.3, -1.5],
      half: wide ? [7.2, 5.2] : [6.2, 5.2],
    }),
    glow: { at: [2, 0, -6], radius: [13, 7], color: ACCENT.amber, alpha: 0.28 },
    labels: [],
  };
}

// ---- BESSview: containers with their own charge and dispatch trace -----

const CONTAINER = { w: 3.1, h: 1.3, d: 1.25 };
const COLUMNS = 3;
const ROWS = 4;

export function site({ points, lines, faces, random }) {
  const { w, h, d } = CONTAINER;
  const units = COLUMNS * ROWS;
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const unit = row * COLUMNS + column;
      const x = (column - (COLUMNS - 1) / 2) * (w + 0.75) - w / 2;
      const z = (row - (ROWS - 1) / 2) * (d + 1.55) - d / 2;
      const phase = unit * 2.17;
      const order = unit / units;
      const glow = unit % 5 === 2 ? LIGHT.sun : unit % 2 ? LIGHT.surplus : LIGHT.foam;

      faces.box([x, 0, z], [x + w, h, z + d], [20, 32, 42], 0.96, { from: 0 });
      lines.box([x, 0, z], [x + w, h, z + d], 2.2, mixColor(ACCENT.slate, LIGHT.white, 0.35), 0.9, { order });
      for (let door = 1; door < 6; door++) {
        const dx = x + (door / 6) * w;
        lines.add([dx, 0.08, z + d], [dx, h - 0.08, z + d], 1.2, ACCENT.slate, 0.7, { order });
      }

      const perUnit = (points.count * 0.8) / units;
      for (let i = 0; i < perUnit; i++) {
        const up = random();
        points.add(
          KIND.RACK, x + 0.06 + random() * (w - 0.12), 0.06 + up * (h - 0.12), z + d + 0.015,
          2.6, mixColor(glow, ACCENT.slate, random() * 0.5), 0.75, up, phase,
        );
      }

      // Telemetry above the unit: charge below the line, discharge above it.
      const level = h + 0.75;
      const back = z + d / 2;
      const steps = 40;
      for (let i = 0; i < steps; i++) {
        lines.add(
          [x + (i / steps) * w, level, back], [x + ((i + 1) / steps) * w, level, back],
          2.6, glow, 0.95, { kind: KIND.TRACE, data: [0, phase, 0, 0], order },
        );
      }
      lines.add([x, level, back], [x + w, level, back], 1, ACCENT.slate, 0.6, { order });
    }
  }
  while (points.left > points.count * 0.02) {
    const [x, z] = [lerp(-9, 9, random()), lerp(-8, 8, random())];
    points.add(KIND.STILL, x, 0, z, 2, ACCENT.slate, 0.3 * gauss(Math.hypot(x, z), 0, 7));
  }
  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [-11 + local * 5, 9.5 - local * 1.5, 14.5],
      target: [0, 0.6, 0],
      half: wide ? [8.7, 5.6] : [7.6, 5],
    }),
    glow: { at: [0, 0, 0], radius: [10, 6], color: ACCENT.slate, alpha: 0.26 },
    labels: [],
  };
}

// ---- Grid model: a line of pylons at sunrise ----------------------------

// Half widths of the cross-arms and the heights of the conductors, in the
// two-level layout common along Dutch 380 kV lines.
const TOWER = { height: 7.4, foot: 0.78, waist: 0.24, waistAt: 4.5 };
const ARMS = [
  { y: 4.9, reach: 2.5, hang: [1.35, 2.45] },
  { y: 6.3, reach: 1.7, hang: [1.65] },
];
const INSULATOR = 0.42;
const ROUTE = [
  [-3.3, 19], [-1.0, 0.6], [4.4, -11], [9.6, -21.5], [14, -31], [17.8, -44.5],
];

function addTower(lines, x, z, order, color) {
  const { height, foot, waist, waistAt } = TOWER;
  const half = (y) => (y < waistAt ? lerp(foot, waist, y / waistAt) : lerp(waist, 0.05, (y - waistAt) / (height - waistAt)));
  const corner = (y, sx, sz) => [x + sx * half(y), y, z + sz * half(y)];
  const levels = [0, 1.3, 2.4, 3.3, 4.0, waistAt, 5.4, 6.3, height];
  const options = { order };
  for (let i = 1; i < levels.length; i++) {
    const [lo, hi] = [levels[i - 1], levels[i]];
    for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      lines.add(corner(lo, sx, sz), corner(hi, sx, sz), 4.4, color, 0.8, options);
      const [nx, nz] = [-sz, sx]; // the next leg around the tower
      lines.add(corner(lo, sx, sz), corner(hi, nx, nz), 2.2, color, 0.5, options);
      lines.add(corner(lo, nx, nz), corner(hi, sx, sz), 2.2, color, 0.5, options);
      if (i > 1) lines.add(corner(lo, sx, sz), corner(lo, nx, nz), 2, color, 0.5, options);
    }
  }
  for (const { y, reach, hang } of ARMS) {
    for (const side of [-1, 1]) {
      const tip = [x + side * reach, y, z];
      for (const depth of [-1, 1]) {
        lines.add(corner(y, side, depth), tip, 3, color, 0.95, options);
        lines.add(corner(y + 0.5, side, depth), tip, 2.2, color, 0.8, options);
      }
      for (const at of hang) {
        lines.add([x + side * at, y, z], [x + side * at, y - INSULATOR, z], 3.4, LIGHT.surplus, 0.8, options);
      }
    }
  }
}

export function pylons({ points, lines, faces, random }) {
  faces.quad([[-90, -0.02, 20], [90, -0.02, 20], [90, -0.02, -62], [-90, -0.02, -62]],
    [[16, 12, 12], [16, 12, 12], [44, 24, 20], [44, 24, 20]], 0.95);
  // Polder: straight ditches that run to the horizon and catch the light.
  for (let i = -16; i <= 16; i++) {
    lines.add([i * 4.6 - 3, 0, 14], [i * 4.6 - 3, 0, -60], 5, mixColor(ACCENT.orange, LIGHT.sun, 0.3), 0.3, { order: 0.2 });
  }

  const steel = mixColor(LIGHT.white, ACCENT.orange, 0.45);
  ROUTE.forEach(([x, z], i) => addTower(lines, x, z, i / ROUTE.length, steel));

  const conductors = ARMS.flatMap(({ y, hang }) =>
    [-1, 1].flatMap((side) => hang.map((at) => ({ side, at: side * at, y: y - INSULATOR }))),
  );
  const flowPoints = points.count * 0.5;
  for (let s = 1; s < ROUTE.length; s++) {
    const [[xa, za], [xb, zb]] = [ROUTE[s - 1], ROUTE[s]];
    const order = s / ROUTE.length;
    lines.span([xa, TOWER.height, za], [xb, TOWER.height, zb], 1.6, steel, 0.6, { order }, 16);
    for (const { side, at, y } of conductors) {
      const congested = side > 0; // the circuit on the right-hand side is full
      const a = [xa + at, y, za];
      const b = [xb + at, y, zb];
      lines.span(a, b, congested ? 4 : 2.4, congested ? LIGHT.congestion : LIGHT.foam, congested ? 0.85 : 0.4, { order }, 18);
      const count = (flowPoints / conductors.length) * [0.34, 0.27, 0.19, 0.12, 0.08][s - 1];
      for (let i = 0; i < count; i++) {
        // Three pulses with tails on a free conductor, a queue on a full one.
        const tail = random() ** 2;
        const pulse = (Math.floor(random() * 3) + 1 - tail * 0.8) / 3;
        points.add(
          KIND.SPAN, ...a, congested ? 5 : 6.6 - 3 * tail, congested ? LIGHT.congestion : LIGHT.sun,
          congested ? 0.6 : 0.8 * (1 - tail) ** 1.5,
          ...b.map((v, k) => v - a[k]), (congested ? 2 : 11) + (congested ? random() : pulse * 0.999),
        );
      }
    }
  }

  // Grass and mist, brighter towards the light.
  while (points.left > 0) {
    const depth = random() ** 1.7;
    const z = lerp(12, -58, depth);
    const x = lerp(-1, 1, random()) * ((14 - z) * 0.9 + 6);
    const lift = random() < 0.25 ? random() * 0.9 : random() * 0.1;
    points.add(KIND.WAVE, x, lift, z, 2.4 + depth * 6, mixColor(ACCENT.orange, LIGHT.sun, random() * 0.6), 0.2 + 0.4 * depth, 0, 0.3);
  }

  return {
    side: (pos, data, i) => pos[i] / (16 - pos[i + 2]),
    rise: (pos, data, i) => (pos[i + 1] - 1.7) / (16 - pos[i + 2]),
    view: (local, wide) => ({
      eye: [wide ? -4.6 : 0.4, 1.7 + local * 1.1, 14.5 - local * 1.8],
      target: [wide ? -3.6 : 2.2, 5.3, -10],
      half: [0, wide ? 12 : 15],
      full: true,
    }),
    maxPoint: 11,
    maxLine: 7,
    glow: { at: [19, 1.5, -62], radius: [34, 17], color: ACCENT.orange, alpha: 0.62 },
    labels: [],
  };
}
