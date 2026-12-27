// Scene: a stylised high-voltage network on the map of the Netherlands.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { NODES, OFFSHORE, OUTLINE } from '../netherlands.js';
import { addTurbine } from './sea.js';

const KM_PER_UNIT = 25;
const CENTRE = [140, 462];
const LINE_HEIGHT = 0.34;
const PYLON_SPACING = 0.62;

const toWorld = ([x, y], height = 0) => [(x - CENTRE[0]) / KM_PER_UNIT, height, (CENTRE[1] - y) / KM_PER_UNIT];

// Main corridors, then thinner regional ones. Loads are invented.
const CORRIDORS = [
  'eemshaven meeden', 'meeden zwolle', 'zwolle ens', 'ens lelystad', 'lelystad diemen', 'diemen krimpen',
  'krimpen geertruidenberg', 'geertruidenberg tilburg', 'tilburg eindhoven', 'eindhoven maasbracht',
  'maasbracht boxmeer', 'boxmeer dodewaard', 'dodewaard doetinchem', 'doetinchem hengelo', 'hengelo zwolle',
  'diemen oostzaan', 'oostzaan beverwijk', 'beverwijk vijfhuizen', 'vijfhuizen bleiswijk', 'bleiswijk wateringen',
  'wateringen maasvlakte', 'maasvlakte crayestein', 'crayestein krimpen', 'bleiswijk krimpen',
  'geertruidenberg rilland', 'rilland borssele',
];
export const REGIONAL = [
  'eemshaven groningen', 'groningen leeuwarden', 'leeuwarden ens', 'meeden emmen', 'emmen hengelo',
  'beverwijk middenmeer', 'utrecht diemen', 'utrecht dodewaard', 'maasbracht maastricht', 'middenmeer oostzaan',
];
const CONGESTED = new Set(['krimpen geertruidenberg', 'ens lelystad', 'geertruidenberg rilland', 'meeden emmen']);
const CABLES = [
  ['seaSouth', 'borssele'], ['seaSouthWest', 'maasvlakte'], ['seaWest', 'beverwijk'],
  ['seaNorthWest', 'beverwijk'], ['seaNorth', 'eemshaven'],
];

function onLand(x, y) {
  let inside = false;
  for (const ring of OUTLINE) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function network({ points, lines, random }) {
  // Land as an even grid of points, the sea as a sparse, moving one.
  const landPoints = Math.floor(points.count * 0.62);
  const step = Math.sqrt((290 * 330 * 0.42) / landPoints);
  for (let y = 300; y < 660; y += step) {
    for (let x = -70; x < 290; x += step) {
      const [wx, , wz] = toWorld([x, y]);
      if (onLand(x, y)) {
        const color = mixColor(ACCENT.green, ACCENT.slate, random() * 0.7);
        points.add(KIND.STILL, wx, 0, wz, 2.7, color, 0.34 + 0.22 * random());
      } else if (x < 110 + (y - 460) * 0.35 && random() < 0.2) {
        points.add(KIND.WAVE, wx, -0.1, wz, 2.4, ACCENT.blue, 0.5, 0, 0.6);
      }
    }
  }
  for (const ring of OUTLINE) {
    const coast = [];
    for (let i = 0; i < ring.length; i += 2) coast.push(toWorld([ring[i], ring[i + 1]]));
    lines.path([...coast, coast[0]], 2.2, ACCENT.green, 0.62, { order: 0 });
  }

  const corridors = [
    ...CORRIDORS.map((name) => ({ name, main: true })),
    ...REGIONAL.map((name) => ({ name, main: false })),
  ];
  const totalLength = corridors.reduce((sum, c) => {
    const [a, b] = c.name.split(' ').map((n) => toWorld(NODES[n], LINE_HEIGHT));
    Object.assign(c, { a, b, length: Math.hypot(b[0] - a[0], b[2] - a[2]) });
    return sum + c.length * (c.main ? 1 : 0.5);
  }, 0);
  const flowPoints = points.left * 0.78;

  corridors.forEach(({ name, main, a, b, length }, index) => {
    const congested = CONGESTED.has(name);
    const color = congested ? LIGHT.congestion : main ? mixColor(ACCENT.green, LIGHT.white, 0.45) : ACCENT.slate;
    const order = 0.15 + (0.7 * index) / corridors.length;
    const spans = Math.max(1, Math.round(length / PYLON_SPACING));
    const at = (t) => [a[0] + (b[0] - a[0]) * t, LINE_HEIGHT, a[2] + (b[2] - a[2]) * t];
    const side = [(-(b[2] - a[2]) / length) * 0.07, 0, ((b[0] - a[0]) / length) * 0.07];
    const count = Math.round((flowPoints * length * (main ? 1 : 0.5) * (congested ? 1.5 : 1)) / totalLength / spans);

    for (let s = 0; s < spans; s++) {
      const p = at(s / spans);
      const q = at((s + 1) / spans);
      lines.add([p[0], 0, p[2]], [p[0], LINE_HEIGHT * 1.12, p[2]], 1.6, LIGHT.foam, 0.5, { order });
      for (const lane of main ? [-1, 1] : [0]) {
        const from = p.map((v, i) => v + side[i] * lane);
        const to = q.map((v, i) => v + side[i] * lane);
        lines.span(from, to, congested ? 4.2 : 1.6, color, congested ? 0.9 : 0.3, { order }, 4);
        const d = to.map((v, i) => v - from[i]);
        // Free lines carry one pulse with a tail per span. Congested lines
        // are packed end to end and crawl.
        for (let i = 0; i < count / (main ? 2 : 1); i++) {
          const tail = random() ** 2;
          points.add(
            KIND.SPAN, ...from, congested ? 4.2 : 5.4 - 2.6 * tail,
            congested ? LIGHT.congestion : mixColor(LIGHT.sun, ACCENT.gold, tail),
            congested ? 0.5 : 0.75 * (1 - tail) ** 1.5, ...d,
            (congested ? 5 : 24) + (congested ? random() : 0.999 - tail * 0.7),
          );
        }
      }
    }
  });

  for (const place of Object.values(NODES)) {
    const [x, , z] = toWorld(place);
    lines.box([x - 0.11, 0, z - 0.11], [x + 0.11, 0.22, z + 0.11], 1.5, LIGHT.white, 0.55, { order: 0.6 });
  }

  // Offshore wind lands on the coast.
  CABLES.forEach(([from, to], index) => {
    const a = toWorld(OFFSHORE[from], 0.04);
    const b = toWorld(NODES[to], 0.04);
    const d = b.map((v, i) => v - a[i]);
    lines.add(a, b, 1.6, ACCENT.blue, 0.8, { order: 0.2 });
    for (let i = 0; i < points.count * 0.012; i++) {
      points.add(KIND.SPAN, ...a, 3.6, LIGHT.foam, 0.75, ...d, 9 + random());
    }
    for (let i = 0; i < 5; i++) {
      addTurbine({ lines }, a[0] + (i % 3) * 0.42 - 0.4, 0, a[2] + (i > 2 ? 0.5 : 0) - 0.2, 0.62, {
        color: LIGHT.white, alpha: 0.85, phase: i * 2 + index, order: 0.1,
      });
    }
  });

  const label = (text, place, height, from = 0, to = 1) => ({ text, at: toWorld(place, height), from, to });
  return {
    side: (pos, data, i) => pos[i],
    view: (local, wide) => {
      const turn = -0.42 + local * 0.6;
      const tilt = 0.86 - local * 0.12;
      const distance = 21 - local * 2;
      return {
        eye: [Math.sin(turn) * Math.cos(tilt) * distance, Math.sin(tilt) * distance, Math.cos(turn) * Math.cos(tilt) * distance],
        target: [wide ? -0.3 : 0, 0, wide ? 0.2 : 0],
        half: [6.6, 6.1],
      };
    },
    glow: { at: [0, 0, 0], radius: [9, 7], color: ACCENT.green, alpha: 0.16 },
    labels: [
      label('Offshore wind', OFFSHORE.seaWest, 1.45),
      label('Congested', [88, 404], 0.75, 0.1),
      label('Room to spare', [262, 436], 0.3, 0.35),
    ],
  };
}
