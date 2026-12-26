// Scenes of the power electronics page: a boost converter on its board, the
// two waveforms that decide its design, a bidirectional on-board charger, and
// a formula student car. Shapes and signals are drawn, not measured.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { TAU, gauss, lerp } from '../math.js';
import { rest } from './rest.js';
import { cylinder, ring } from './shapes.js';

const COPPER = [226, 132, 72];
const MASK = [9, 30, 24]; // solder mask, unlit
const FERRITE = [30, 32, 38];
const PLASTIC = [18, 22, 28];
const SOLDER = mixColor(LIGHT.white, ACCENT.slate, 0.35);

const minus = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => Math.hypot(...minus(a, b));

// Points that run along a path of straight pieces at one common speed.
function current(points, path, count, { speed = 2.4, size = 4, color, alpha = 0.7, spread = 0, kind = KIND.TRACK, back = false }, random) {
  const pieces = path.slice(1).map((to, i) => [path[i], to]);
  const total = pieces.reduce((sum, [a, b]) => sum + distance(a, b), 0);
  for (const [a, b] of pieces) {
    const length = distance(a, b);
    const rate = Math.max(1, Math.round((speed / length) * 100));
    for (let i = 0; i < (count * length) / total; i++) {
      const tail = random() ** 2; // pulses with a tail
      const pulses = Math.max(1, Math.round(length / 1.6));
      const phase = (Math.floor(random() * pulses) + 1 - tail * 0.85) / pulses;
      const aside = (random() - 0.5) * spread;
      points.add(
        kind, a[0], a[1], a[2] + aside, size * (1 - 0.4 * tail), color, alpha * (1 - tail) ** 1.3 + 0.08,
        ...minus(b, a), (back ? -1 : 1) * (rate + phase * 0.999),
      );
    }
  }
}

// ---- the boost stage, used on the board and under the waveforms ---------

const STAGE = {
  input: -7.4, capsIn: -5.7, inductor: -3.1, node: [-1.1, 1.3], switch: 0.35, diode: 2.1, capsOut: 4.0, output: 6.4,
};
const TRACE = 0.62; // half width of the power path

function copperTrace({ faces, lines }, x0, x1, y, half, order) {
  faces.quad([[x0, y, half], [x1, y, half], [x1, y, -half], [x0, y, -half]], COPPER.map((v) => v * 0.42), 0.95);
  for (const side of [-half, half]) lines.add([x0, y, side], [x1, y, side], 2.4, COPPER, 0.9, { order });
}

function chip({ faces, lines }, [x, y, z], [w, h, d], color, order, edge = SOLDER) {
  const [low, high] = [[x - w / 2, y, z - d / 2], [x + w / 2, y + h, z + d / 2]];
  faces.box(low, high, color, 0.98, { from: y });
  lines.box(low, high, 1.7, edge, 0.75, { order });
}

function boostStage({ points, lines, faces, random }, y, share) {
  const top = y + 0.03;
  const parts = { faces, lines };
  copperTrace(parts, STAGE.input, STAGE.inductor - 1.0, top, TRACE, 0.05);
  copperTrace(parts, STAGE.node[0] - 0.7, STAGE.node[1], top, TRACE, 0.4);
  copperTrace(parts, STAGE.diode + 0.4, STAGE.output, top, TRACE, 0.7);

  // Terminals.
  for (const x of [STAGE.input, STAGE.output]) {
    for (const z of [-0.62, 0.62]) {
      chip(parts, [x, y, z], [1.3, 0.95, 1.1], PLASTIC, x < 0 ? 0 : 0.95);
      ring(lines, [x, y + 0.97, z], 0.3, 2.2, SOLDER, 0.9, { steps: 16, order: x < 0 ? 0 : 0.95 });
    }
  }
  // Ceramic capacitors from the rail to ground.
  for (const [x, order] of [[STAGE.capsIn, 0.15], [STAGE.capsOut, 0.8]]) {
    for (let i = 0; i < 3; i++) chip(parts, [x + (i - 1) * 0.62, y, 1.15], [0.4, 0.34, 0.8], [92, 66, 44], order);
  }
  // The inductor: a low ferrite drum with its winding showing in the waist.
  const drum = [STAGE.inductor, y, 0];
  cylinder(faces, drum, 1.5, 0.2, FERRITE, 0.98);
  cylinder(faces, [drum[0], y + 0.2, 0], 1.12, 0.75, COPPER.map((v) => v * 0.4), 0.98);
  cylinder(faces, [drum[0], y + 0.95, 0], 1.5, 0.22, FERRITE, 0.98);
  for (let turn = 0; turn < 7; turn++) ring(lines, [drum[0], y + 0.26 + turn * 0.105, 0], 1.14, 2.4, COPPER, 0.95, { order: 0.25 });
  for (const h of [0, 0.2, 0.95, 1.17]) ring(lines, [drum[0], y + h, 0], 1.5, 1.8, SOLDER, 0.75, { order: 0.25 });
  // The switch, with three leads to ground, and the diode after it.
  chip(parts, [STAGE.switch, y, 1.25], [1.25, 0.38, 1.05], PLASTIC, 0.5);
  for (let i = -1; i <= 1; i++) lines.add([STAGE.switch + i * 0.36, y + 0.06, 1.78], [STAGE.switch + i * 0.36, y + 0.06, 2.15], 9, SOLDER, 0.9, { order: 0.5 });
  chip(parts, [STAGE.diode, y, 0], [1.1, 0.42, 0.85], PLASTIC, 0.6);
  lines.add([STAGE.diode + 0.3, y + 0.43, -0.4], [STAGE.diode + 0.3, y + 0.43, 0.4], 9, SOLDER, 0.8, { order: 0.6 });

  const flow = { color: LIGHT.sun, size: 4.6, alpha: 0.95, spread: 1.0 };
  current(points, [[STAGE.input, top + 0.04, 0], [STAGE.inductor - 1.5, top + 0.04, 0]], share * 0.24, flow, random);
  current(points, [[STAGE.inductor + 1.5, top + 0.04, 0], [STAGE.diode - 0.55, top + 0.04, 0]], share * 0.2, flow, random);
  current(points, [[STAGE.diode + 0.55, top + 0.04, 0], [STAGE.output, top + 0.04, 0]], share * 0.24, flow, random);
  // The magnetic field closes outside the drum.
  for (let i = 0; i < share * 0.32; i++) {
    const [a, b] = [random() * TAU, random() * TAU];
    const loop = 0.75 + 0.2 * Math.floor(random() * 3);
    const r = 1.35 + loop * Math.cos(b);
    points.add(
      KIND.STILL, drum[0] + Math.cos(a) * r, y + 0.6 + loop * 0.85 * Math.sin(b), Math.sin(a) * r,
      2.4, mixColor(ACCENT.orange, LIGHT.sun, random() * 0.6), 0.32,
    );
  }
}

// A flowing ribbon that follows one of the two signals of the stage.
function trace({ lines, faces, points, random }, signal, { x0, x1, y, z, height, half, color, count }) {
  const step = 0.035;
  const options = { kind: KIND.SCOPE, data: [signal, height, 0, 0] };
  for (let x = x0; x < x1; x += step) {
    const order = (x - x0) / (x1 - x0);
    lines.add([x, y, z + half], [x + step, y, z + half], 4.2, color, 1, { ...options, order });
    lines.add([x, y, z - half], [x + step, y, z - half], 2, color, 0.45, { ...options, order });
    faces.quad([[x, y, z + half], [x + step, y, z + half], [x + step, y, z - half], [x, y, z - half]], color.map((v) => v * 0.3), 0.85, options);
  }
  for (let i = 0; i < count; i++) {
    points.add(
      KIND.SCOPE, lerp(x0, x1, random()), y + 0.03, z + lerp(-half, half, random()),
      3.2, mixColor(color, LIGHT.white, random() * 0.6), 0.6, signal, height,
    );
  }
}

// ---- hero: the board ----------------------------------------------------

export function board(writers) {
  const { points, lines, faces, random } = writers;
  const total = points.count;
  const [x0, x1, z0, z1] = [-9.4, 9.4, -6.6, 3.6];
  faces.box([x0, -0.3, z0], [x1, 0, z1], MASK, 0.97, { from: -0.3 });
  lines.box([x0, -0.3, z0], [x1, 0, z1], 2.6, mixColor(ACCENT.gold, COPPER, 0.5), 0.8);
  // The inner layers show at the edge of the board.
  for (const y of [-0.1, -0.2]) lines.add([x0, y, z1], [x1, y, z1], 2, COPPER, 0.8);

  boostStage(writers, 0, total * 0.42);

  // The controller, its pins, and thin traces with 45 degree corners.
  const mcu = [1.6, 0, -4.2];
  chip(writers, mcu, [2.1, 0.26, 1.5], PLASTIC, 0.6);
  for (let i = 0; i < 8; i++) {
    const x = mcu[0] - 0.84 + i * 0.24;
    for (const side of [-1, 1]) lines.add([x, 0.05, mcu[2] + side * 0.75], [x, 0.05, mcu[2] + side * 1.02], 5, SOLDER, 0.85, { order: 0.6 });
  }
  const signals = [
    [[0.76, -3.18], [0.76, -2.4], [-0.75, -0.9], [-0.75, 1.25], [-0.28, 1.25]], // gate drive
    [[1.0, -3.18], [1.0, -2.7], [-1.0, -2.7], [-4.9, -2.7], [-5.7, -1.9], [-5.7, -0.62]], // input voltage
    [[2.2, -3.18], [2.2, -2.3], [3.2, -1.3], [4.0, -1.3], [4.0, -0.62]], // output voltage
    [[2.44, -5.22], [2.44, -5.7], [6.2, -5.7], [7.4, -4.5], [7.4, -2.9]],
    [[0.76, -5.22], [0.76, -5.9], [-5.6, -5.9], [-6.8, -4.7], [-6.8, -3.2]],
  ];
  signals.forEach((corners, i) => {
    const path = corners.map(([x, z]) => [x, 0.035, z]);
    lines.path(path, 3.4, COPPER, 0.85, { order: 0.65 });
    const color = i === 0 ? LIGHT.surplus : LIGHT.foam;
    current(points, path, total * (i === 0 ? 0.06 : 0.03), { color, size: 3.6, alpha: 0.95, speed: 1.6 }, random);
    const [x, z] = corners.at(-1);
    ring(lines, [x, 0.035, z], 0.13, 3, COPPER, 0.9, { steps: 14, order: 0.7 });
  });

  // Small parts and the stitching of the ground plane.
  for (let i = 0; i < 26; i++) {
    const x = lerp(-8.4, 8.6, random());
    const z = lerp(-6.0, -1.4, random());
    if (Math.abs(x - mcu[0]) < 1.9 && Math.abs(z - mcu[2]) < 1.6) continue;
    chip(writers, [x, 0, z], random() < 0.5 ? [0.36, 0.12, 0.2] : [0.2, 0.12, 0.36], [60, 52, 44], random());
  }
  const vias = total * 0.12;
  const pitch = Math.sqrt(((x1 - x0) * (z1 - z0)) / vias);
  for (let x = x0 + pitch / 2; x < x1; x += pitch) {
    for (let z = z0 + pitch / 2; z < z1; z += pitch) {
      if (Math.abs(z) < 0.75) continue;
      points.add(KIND.STILL, x, 0.02, z, 1.8, COPPER, 0.35 + 0.3 * gauss(Math.hypot(x, z), 0, 4));
    }
  }

  trace(writers, 0, { x0: -0.2, x1: 15, y: 2.5, z: -1.6, height: 1.7, half: 0.34, color: LIGHT.sun, count: total * 0.16 });

  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [(wide ? -9.5 : -7.5) + local * 4.5, 7.4 + local * 1.5, 13.5 - local * 1.5],
      target: [wide ? -2.6 : 0, wide ? 0.6 : 0.4, -0.6],
      half: wide ? [7.6, 4.9] : [6.2, 4],
      region: wide ? undefined : { x: 0, y: -0.62, w: 0.9, h: 0.4 }, // below the title
    }),
    glow: { at: [0, 0, -1], radius: [13, 7], color: ACCENT.orange, alpha: 0.34 },
    labels: [],
  };
}

// ---- the optimiser: voltage above, current below, parts underneath ------

export function converter(writers) {
  const { points, lines } = writers;
  const total = points.count;
  const reach = { x0: -7.2, x1: 7.2, z: 0, half: 0.45 };
  trace(writers, 0, { ...reach, y: 2.1, height: 2.0, color: LIGHT.sun, count: total * 0.3 });
  trace(writers, 1, { ...reach, y: -1.6, height: 1.7, color: ACCENT.orange, count: total * 0.3 });
  for (const y of [2.1, -1.6]) lines.add([reach.x0, y, 0.45], [reach.x1, y, 0.45], 1.2, ACCENT.slate, 0.6);
  boostStage(writers, -4.7, total * 0.4);

  // One switching period, measured off between the two signals.
  const [from, to, y] = [-2, 2, 1.25];
  lines.add([from, y, 0.45], [to, y, 0.45], 1.6, LIGHT.white, 0.8, { order: 0.9 });
  for (const x of [from, to]) lines.add([x, y - 0.18, 0.45], [x, y + 0.18, 0.45], 1.6, LIGHT.white, 0.8, { order: 0.9 });

  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [-5.5 + local * 9, 3.4 - local * 0.6, 17],
      target: [0, -0.4, 0],
      half: wide ? [7.7, 5.6] : [7, 5.4],
    }),
    glow: { at: [0, -1, 0], radius: [10, 6], color: ACCENT.orange, alpha: 0.26 },
    labels: [
      { text: 'Switch node voltage', at: [-5.6, 5.55, 0.45], from: 0, to: 1 },
      { text: 'Inductor current', at: [-5.8, 0.6, 0.45], from: 0, to: 1 },
      { text: 'One period: 2.9 µs', at: [0, 0.98, 0.45], from: 0, to: 1, small: true },
    ],
  };
}

// ---- the on-board charger: energy runs both ways ------------------------

const PHASES = [
  { y: 2.3, color: ACCENT.orange },
  { y: 0, color: LIGHT.sun },
  { y: -2.3, color: ACCENT.amber },
];
const RECTIFIER = { x0: -3.5, x1: -1.7 };
const CORE = { x0: 0.6, x1: 2.7, y: 1.35 };
const PACK = { x0: 4.6, x1: 7.3, y: 1.7, z: 1.0 };
const RAIL = 1.1; // height of the direct-current rails above and below the axis

export function charger(writers) {
  const { points, lines, faces, random } = writers;
  const total = points.count;

  // Both directions share every conductor. Scrolling swaps which one is lit.
  const both = (path, count, options = {}) => {
    const shared = { kind: KIND.DUPLEX, speed: 1.7, size: 5, alpha: 0.95, spread: 0.24, ...options };
    current(points, path, count, { ...shared, color: LIGHT.surplus }, random);
    current(points, path, count, { ...shared, color: LIGHT.sun, back: true }, random);
  };

  PHASES.forEach(({ y, color }, i) => {
    const data = [(i / 3) * TAU, 0.62, 0, 0];
    const step = 0.06;
    for (let x = -7.6; x < RECTIFIER.x0; x += step) {
      const order = (x + 7.6) / 12;
      for (const [z, width, alpha] of [[0.4, 4, 1], [-0.4, 2, 0.45]]) {
        lines.add([x, y, z], [x + step, y, z], width, color, alpha, { kind: KIND.PHASE, data, order });
      }
      faces.quad([[x, y, 0.4], [x + step, y, 0.4], [x + step, y, -0.4], [x, y, -0.4]], color.map((v) => v * 0.28), 0.85, { kind: KIND.PHASE, data });
    }
    for (let n = 0; n < total * 0.07; n++) {
      points.add(KIND.PHASE, lerp(-7.6, RECTIFIER.x0, random()), y + 0.03, lerp(-0.4, 0.4, random()), 3.2, mixColor(color, LIGHT.white, 0.5 * random()), 0.6, data[0], data[1]);
    }
    // One leg of the rectifier: two switches between the rails.
    for (const side of [-1, 1]) {
      chip(writers, [(RECTIFIER.x0 + RECTIFIER.x1) / 2, y + side * 0.5 - 0.3, 0], [1.0, 0.6, 0.9], PLASTIC, 0.3, color);
    }
    both([[RECTIFIER.x0, y, 0.55], [RECTIFIER.x1, y, 0.55]], total * 0.012);
  });
  const [floor, roof] = [-3.35, 3.35];
  lines.box([RECTIFIER.x0, floor, -0.75], [RECTIFIER.x1, roof, 0.75], 2.6, LIGHT.foam, 0.85, { order: 0.3 });

  // Direct-current rails, broken by the transformer: nothing but field crosses.
  for (const side of [-1, 1]) {
    const y = side * RAIL;
    for (const [x0, x1, order] of [[RECTIFIER.x1, CORE.x0 - 0.3, 0.45], [CORE.x1 + 0.3, PACK.x0, 0.75]]) {
      lines.add([x0, y, 0], [x1, y, 0], 7, COPPER, 0.6, { order });
      const path = side > 0 ? [[x0, y, 0.08], [x1, y, 0.08]] : [[x1, y, 0.08], [x0, y, 0.08]];
      both(path, total * 0.05);
    }
  }

  // The transformer: a ferrite window with a coil around each leg.
  const { x0, x1, y } = CORE;
  const bar = 0.42;
  const ferrite = (low, high) => {
    faces.box(low, high, FERRITE, 0.98, { from: low[1] });
    lines.box(low, high, 1.8, SOLDER, 0.7, { order: 0.6 });
  };
  ferrite([x0, y, -bar / 2], [x1, y + bar, bar / 2]);
  ferrite([x0, -y - bar, -bar / 2], [x1, -y, bar / 2]);
  ferrite([x0, -y, -bar / 2], [x0 + bar, y, bar / 2]);
  ferrite([x1 - bar, -y, -bar / 2], [x1, y, bar / 2]);
  [[x0 + bar / 2, 9, ACCENT.orange], [x1 - bar / 2, 6, LIGHT.surplus]].forEach(([x, turns, color]) => {
    const steps = turns * 22;
    const at = (i) => {
      const a = (i / steps) * turns * TAU;
      return [x + Math.cos(a) * 0.5, lerp(-RAIL, RAIL, i / steps), Math.sin(a) * 0.5];
    };
    for (let i = 0; i < steps; i++) lines.add(at(i), at(i + 1), 6, color, 0.95, { order: 0.6 });
  });
  const middle = y + bar / 2;
  const loop = [[x0 + bar / 2, middle, 0.25], [x1 - bar / 2, middle, 0.25], [x1 - bar / 2, -middle, 0.25], [x0 + bar / 2, -middle, 0.25], [x0 + bar / 2, middle, 0.25]];
  both(loop, total * 0.05, { alpha: 0.6, size: 3.6 });

  // The battery pack in the car.
  const { x0: left, x1: right, y: half, z: deep } = PACK;
  faces.quad([[left, -half, -deep], [right, -half, -deep], [right, half, -deep], [left, half, -deep]], [16, 26, 32], 0.9, { from: -half });
  lines.box([left, -half, -deep], [right, half, deep], 3.2, LIGHT.foam, 0.95, { order: 0.9 });
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 5; column++) {
      const x = lerp(left, right, (column + 0.5) / 5);
      const base = lerp(-half, half, row / 3) + 0.12;
      ring(lines, [x, base, 0], 0.2, 1.5, LIGHT.foam, 0.7, { steps: 14, order: 0.9 });
      ring(lines, [x, base + 0.82, 0], 0.2, 1.5, LIGHT.foam, 0.9, { steps: 14, order: 0.9 });
      for (const dx of [-0.2, 0.2]) lines.add([x + dx, base, 0], [x + dx, base + 0.82, 0], 1.5, LIGHT.foam, 0.7, { order: 0.9 });
      for (let i = 0; i < (total * 0.16) / 15; i++) {
        const a = random() * TAU;
        points.add(KIND.STILL, x + Math.cos(a) * 0.17, base + random() * 0.8, Math.sin(a) * 0.17, 2.8, mixColor(ACCENT.teal, LIGHT.surplus, random()), 0.6);
      }
    }
  }

  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [-7 + local * 12, 3.6 - local * 1.4, 18],
      target: [0, 0.1, 0],
      half: wide ? [8.1, 4.9] : [7.8, 4.6],
    }),
    glow: { at: [1.6, 0, 0], radius: [10, 6], color: ACCENT.amber, alpha: 0.24 },
    labels: [
      { text: 'Three phases', at: [-5.7, 3.75, 0], from: 0, to: 1, small: true },
      { text: 'Rectifier', at: [-2.6, 3.95, 0], from: 0, to: 1, small: true },
      { text: 'Isolated DAB', at: [1.65, 2.35, 0], from: 0, to: 1, small: true },
      { text: 'Battery', at: [5.95, 2.25, 0], from: 0, to: 1, small: true },
      { text: 'Grid to vehicle', at: [1.65, -2.6, 0], from: 0, to: 0.42 },
      { text: 'Vehicle to grid', at: [1.65, -2.6, 0], from: 0.52, to: 1 },
    ],
  };
}

// ---- formula student car ------------------------------------------------

// Cross-sections of the body from tail to nose: x, half width, floor, top.
const BODY = [
  [-3.0, 0.32, 0.55, 1.35], [-2.2, 0.5, 0.4, 1.6], [-1.2, 0.62, 0.32, 1.65], [-0.4, 0.62, 0.3, 1.45],
  [0.6, 0.55, 0.3, 1.2], [1.8, 0.46, 0.32, 1.12], [3.0, 0.36, 0.4, 0.98], [4.1, 0.24, 0.48, 0.8], [4.7, 0.12, 0.54, 0.68],
];
const WHEEL = { radius: 0.72, width: 0.56, track: 1.45, front: 2.75, rear: -2.35 };

export function racer({ points, lines, faces, random }) {
  const total = points.count;
  const steel = mixColor(LIGHT.white, ACCENT.orange, 0.2);
  // Eight-sided sections: corners cut off, so the body reads as a monocoque.
  const section = ([x, w, low, high]) => {
    const cut = 0.3;
    const [ya, yb] = [lerp(low, high, cut), lerp(low, high, 1 - cut)];
    return [[w * 0.7, low], [w, ya], [w, yb], [w * 0.55, high], [-w * 0.55, high], [-w, yb], [-w, ya], [-w * 0.7, low]].map(([z, y]) => [x, y, z]);
  };
  BODY.forEach((station, i) => {
    const order = i / BODY.length;
    const here = section(station);
    here.forEach((corner, k) => lines.add(corner, here[(k + 1) % 8], 2, steel, 0.65, { order }));
    if (i === 0) return;
    const before = section(BODY[i - 1]);
    here.forEach((corner, k) => {
      const next = (k + 1) % 8;
      lines.add(before[k], corner, 2.8, k === 2 || k === 5 ? ACCENT.orange : steel, 0.9, { order });
      faces.quad([before[k], corner, here[next], before[next]], [26, 20, 20], 0.97, { from: 0.3 });
      // Energy from the pack behind the driver to the rear axle glows through the skin.
      const count = (total * 0.32) / (BODY.length * 8);
      for (let n = 0; n < count; n++) {
        const [t, u] = [random(), random()];
        const p = corner.map((v, axis) => lerp(lerp(before[k][axis], v, t), lerp(before[next][axis], here[next][axis], t), u));
        const heat = gauss(p[0], -1.8, 1.3);
        points.add(KIND.STILL, p[0], p[1], p[2] * 1.02, 2.6, mixColor(ACCENT.slate, LIGHT.sun, heat), 0.22 + 0.6 * heat);
      }
    });
  });

  // Roll hoop, helmet and wings.
  const hoop = [[-0.55, 1.5, -0.42], [-0.7, 2.35, -0.25], [-0.7, 2.35, 0.25], [-0.55, 1.5, 0.42]];
  lines.path(hoop, 6, steel, 1, { order: 0.4 });
  for (const tilt of [-0.18, 0, 0.18]) ring(lines, [0.0 + tilt, 1.72, 0], 0.3 - Math.abs(tilt) * 0.4, 2.2, LIGHT.sun, 0.9, { axis: 'x', steps: 20, order: 0.45 });
  ring(lines, [0, 1.72, 0], 0.3, 2.2, LIGHT.sun, 0.9, { axis: 'z', steps: 20, order: 0.45 });
  const wing = (x, y, half, chord, plate) => {
    for (const [dx, dy] of [[0, 0], [-chord * 0.8, chord * 0.36]]) {
      faces.quad([[x + dx, y + dy, half], [x + dx - chord, y + dy + 0.12, half], [x + dx - chord, y + dy + 0.12, -half], [x + dx, y + dy, -half]], [58, 34, 26], 0.95);
      lines.add([x + dx, y + dy, -half], [x + dx, y + dy, half], 3, ACCENT.orange, 0.95, { order: 0.9 });
      lines.add([x + dx - chord, y + dy + 0.12, -half], [x + dx - chord, y + dy + 0.12, half], 2.4, steel, 0.8, { order: 0.9 });
    }
    for (const side of [-half, half]) {
      const end = [[x + 0.1, y - plate, side], [x - chord * 2, y - plate, side], [x - chord * 2, y + plate * 1.4, side], [x + 0.1, y + plate * 0.6, side]];
      lines.path([...end, end[0]], 2.4, steel, 0.9, { order: 0.95 });
    }
  };
  wing(5.1, 0.34, 1.55, 0.42, 0.24);
  wing(-3.15, 2.0, 1.1, 0.5, 0.42);
  for (const side of [-0.3, 0.3]) lines.add([-2.7, 1.4, side], [-3.4, 2.0, side], 3, steel, 0.8, { order: 0.9 });

  // Wheels turn, wishbones hold them.
  for (const x of [WHEEL.front, WHEEL.rear]) {
    for (const side of [-1, 1]) {
      const { radius, width, track } = WHEEL;
      const inner = side * (track - width / 2);
      const outer = side * (track + width / 2);
      const hub = [x, radius, outer];
      for (const z of [inner, outer]) ring(lines, [x, radius, z], radius, 5, steel, 0.95, { axis: 'z', order: 0.6 });
      ring(lines, [x, radius, outer], radius * 0.6, 2.4, LIGHT.sun, 0.9, { axis: 'z', order: 0.6 });
      for (let i = 0; i < 40; i++) {
        const [a, b] = [(i / 40) * TAU, ((i + 1) / 40) * TAU];
        const at = (angle, z) => [x + Math.cos(angle) * radius, radius + Math.sin(angle) * radius, z];
        faces.quad([at(a, inner), at(b, inner), at(b, outer), at(a, outer)], [20, 20, 24], 0.98);
        if (i % 2) lines.add(at(a, inner), at(a, outer), 1.6, ACCENT.slate, 0.6, { kind: KIND.ROTOR, data: [x, radius, 0, 0], order: 0.6 });
        faces.quad([at(a, outer), at(b, outer), hub, hub], [24, 24, 28], 0.98);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        lines.add(hub, [x + Math.cos(a) * radius * 0.6, radius + Math.sin(a) * radius * 0.6, outer], 3.4, LIGHT.sun, 0.9, { kind: KIND.ROTOR, data: [...hub, 0], order: 0.6 });
      }
      for (const [dx, y] of [[-0.55, 0.5], [0.55, 0.5], [-0.45, 0.95], [0.45, 0.95]]) {
        lines.add([x + dx, y, side * 0.45], [x, y, inner], 2.6, steel, 0.85, { order: 0.7 });
      }
    }
  }

  // Track and slipstream.
  for (let i = -7; i <= 7; i++) lines.add([-26, 0, i * 2.2], [26, 0, i * 2.2], 2.4, mixColor(ACCENT.orange, ACCENT.slate, 0.6), i % 7 === 0 ? 0.5 : 0.16);
  const trail = 22;
  while (points.left > trail) {
    const low = random() < 0.62;
    const z = lerp(-9, 5, random());
    const y = low ? 0.02 : 0.3 + random() ** 1.6 * 4.6;
    const [phase, speed, strength] = [random(), 0.14 + random() * 0.1, 0.2 + 0.55 * random()];
    const color = mixColor(low ? ACCENT.orange : LIGHT.foam, LIGHT.sun, random() * 0.7);
    for (let i = 0; i < trail; i++) {
      const back = i / trail;
      // The wind meets the car, so it runs from the nose to the tail.
      points.add(KIND.TRACK, 13, y, z, 2.6, color, strength * (1 - back) ** 1.3, -26, 0, 0, Math.round(speed * 100) + ((phase - back * 0.05 + 1) % 1) * 0.999);
    }
  }

  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => ({
      eye: [9.5 - local * 7, 3.0 + local * 1.4, 11.5],
      target: [wide ? 0.6 : 0.8, wide ? 1.0 : 1.2, 0],
      half: wide ? [5.6, 3.7] : [4.9, 3.4],
    }),
    glow: { at: [-1.6, 0.8, -2], radius: [9, 4.5], color: ACCENT.orange, alpha: 0.4 },
    labels: [],
  };
}

export const SCENES = { board, converter, charger, racer, rest };
