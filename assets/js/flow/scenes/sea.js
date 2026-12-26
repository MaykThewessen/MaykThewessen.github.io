// Scene: wind and sunlight over the North Sea. Also used as the calm close.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { TAU, gauss, lerp } from '../math.js';

const EYE_Y = 1.7;
const EYE_Z = 13;
const ROWS = 118;
const NEAR_Z = 8;
const FAR_Z = -56;
const TRAIL = 26; // points in one gust of wind

// Turbines: x, z, height of the hub.
const TURBINES = [
  [10.4, -9, 6.6],
  [19.5, -19, 6.6],
  [4.6, -21, 6.6],
  [31, -30, 6.6],
  [12, -31, 6.6],
  [-6, -33, 6.6],
  [23, -42, 6.6],
  [2, -43, 6.6],
  [-19, -45, 6.6],
  [40, -46, 6.6],
  [-34, -50, 6.6],
];

export function addTurbine({ lines }, x, y, z, hub, { color, alpha, phase, order = 0 }) {
  const top = [x, y + hub, z];
  const blade = hub * 0.62;
  const solid = { order };
  lines.add([x, y, z], top, -hub * 4.2, color, alpha, solid);
  lines.add([x - hub * 0.012, y + hub, z], [x + hub * 0.05, y + hub, z], hub * 4.6, color, alpha, solid);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * TAU;
    const tip = [x + Math.sin(angle) * blade, y + hub + Math.cos(angle) * blade, z];
    lines.add(top, tip, -hub * 2.9, color, alpha, { kind: KIND.ROTOR, data: [...top, phase], order });
  }
}

// On a phone the text takes the sky. Seen from here whole turbines fit below
// it, one of them in front of the sun. The horizon is a height on the screen,
// from -1 at the bottom to 1 at the top.
const stackedView = (rise, horizon) => ({
  eye: [-6, EYE_Y + rise, EYE_Z - rise],
  target: [0.6, EYE_Y + rise, -20],
  half: [0, 33],
  shift: [0, horizon],
  full: true,
});

function seaScene({ sun, gusts, swellHeight, brightness, view }) {
  return function build({ points, lines, faces, random }) {
    // Water: a dark sheet that hides the lower half of the sun.
    faces.quad(
      [[-120, -0.3, NEAR_Z + 4], [120, -0.3, NEAR_Z + 4], [120, -0.3, FAR_Z - 1], [-120, -0.3, FAR_Z - 1]],
      [[5, 14, 28], [5, 14, 28], [12, 32, 52], [12, 32, 52]],
      [0.9, 0.9, 0.96, 0.96],
      { kind: KIND.WAVE },
    );

    const total = points.count;
    const seaPoints = Math.floor(total * 0.56);
    const perRow = Math.floor(seaPoints / ROWS);
    for (let r = 0; r < ROWS; r++) {
      const share = (r / (ROWS - 1)) ** 1.15; // even rows on screen, not on the water
      const z = EYE_Z - 1 / lerp(1 / (EYE_Z - FAR_Z), 1 / (EYE_Z - NEAR_Z), share);
      const reach = (EYE_Z - z) * 1.05 + 2;
      const near = gauss(z, NEAR_Z, 40);
      const offset = random();
      for (let i = 0; i < perRow; i++) {
        const x = ((i + offset + (random() - 0.5) * 0.35) / perRow - 0.5) * 2 * reach;
        const path = sun.x * ((EYE_Z - z) / (EYE_Z - sun.z));
        const glint = gauss(x, path, 1.0 + (EYE_Z - z) * 0.055);
        const isGold = random() < glint * 0.95;
        const color = isGold ? LIGHT.sun : mixColor(ACCENT.blue, LIGHT.foam, random() * 0.5);
        points.add(
          KIND.WAVE, x, -0.1, z,
          (isGold ? 3.6 : 2.6) + (EYE_Z - z) * 0.075, color,
          (isGold ? 0.95 : 0.34 + 0.2 * near) * brightness,
          isGold ? 1 : 0, swellHeight,
        );
      }
    }

    // The sun: a sunflower spiral, the densest packing of equal points.
    const sunPoints = Math.floor(total * 0.12);
    for (let i = 0; i < sunPoints; i++) {
      const r = Math.sqrt((i + 0.5) / sunPoints);
      const a = i * 2.39996323;
      const color = mixColor(LIGHT.sun, ACCENT.orange, r * 0.75);
      points.add(
        KIND.STILL, sun.x + Math.cos(a) * r * sun.radius, sun.y + Math.sin(a) * r * sun.radius, sun.z,
        11 - 3 * r, color, (0.75 - 0.35 * r) * brightness,
      );
    }

    // Wind: trails of points that bend over the turbines.
    while (points.left > TRAIL) {
      const z = lerp(-34, 2, random());
      const depth = EYE_Z - z;
      const x = (random() - 0.45) * depth * 1.9;
      const y = 1.2 + random() ** 1.3 * depth * 0.62;
      const speed = 0.035 + random() * 0.03;
      const phase = random();
      const wobble = random() * 0.8 + x * 0.05;
      const color = mixColor(LIGHT.foam, random() < 0.25 ? LIGHT.sun : ACCENT.blue, random() * 0.7);
      const strength = (0.3 + 0.5 * random()) * gusts;
      for (let i = 0; i < TRAIL; i++) {
        const back = i / TRAIL;
        points.add(
          KIND.WIND, x, y, z, 1.6 + depth * 0.055, color, strength * (1 - back) ** 1.4,
          depth * 1.6, speed, phase - back * 0.075 + 1, wobble,
        );
      }
    }

    TURBINES.forEach(([x, z, hub], i) => {
      const distance = (EYE_Z - z) / 60;
      addTurbine({ lines }, x, -0.2, z, hub, {
        color: mixColor(LIGHT.white, ACCENT.blue, 0.25 + distance * 0.6),
        alpha: (0.92 - distance * 0.45) * brightness,
        phase: i * 1.9,
        order: i / TURBINES.length,
      });
    });

    return {
      side: (pos, data, i) => pos[i] / (EYE_Z - pos[i + 2]),
      rise: (pos, data, i) => (pos[i + 1] - EYE_Y) / (EYE_Z - pos[i + 2]),
      view,
      glow: { at: [sun.x, sun.y + 0.4, sun.z], radius: [sun.glow * 1.9, sun.glow], color: sun.color, alpha: sun.light },
      labels: [],
    };
  };
}

export const sea = seaScene({
  sun: { x: 15, y: 1.6, z: -58, radius: 6.2, glow: 25, light: 0.62, color: ACCENT.amber },
  gusts: 1,
  swellHeight: 1,
  brightness: 1,
  view: (local, wide) => (wide ? {
    eye: [0, EYE_Y + local * 2.6, EYE_Z - local * 1.5],
    target: [0, 3.3 - local * 2.2, -20],
    half: [0, 12.5],
    full: true,
  } : stackedView(local * 1.5, -0.69)),
});

export const calm = seaScene({
  sun: { x: 0, y: 7.5, z: -58, radius: 4.6, glow: 30, light: 0.34, color: ACCENT.orange },
  gusts: 0.55,
  swellHeight: 0.55,
  brightness: 0.8,
  view: (local, wide) => (wide ? {
    eye: [0, 1.9, EYE_Z],
    target: [0, 6.2 - local * 0.4, -20],
    half: [0, 12.5],
    full: true,
  } : stackedView(0, -0.5)),
});
