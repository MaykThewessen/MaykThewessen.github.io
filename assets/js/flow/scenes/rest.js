// Pause between scenes: the points drift up and go out, so that the page can
// be read without anything moving behind it.

import { ACCENT, LIGHT, mixColor } from '../palette.js';
import { KIND } from '../geometry.js';
import { lerp } from '../math.js';

export function rest({ points, random }) {
  while (points.left > 0) {
    const color = mixColor(ACCENT.orange, LIGHT.sun, random());
    points.add(KIND.STILL, lerp(-16, 16, random()), lerp(6, 17, random()), lerp(-22, 4, random()), 3, color, 0);
  }
  return {
    empty: true,
    side: (pos, data, i) => pos[i],
    view: () => ({ eye: [0, 4.5, 14], target: [0, 6.5, -10], half: [0, 11], full: true }),
    glow: { at: [0, 0, -60], radius: [30, 10], color: ACCENT.gold, alpha: 0 },
    labels: [],
  };
}
