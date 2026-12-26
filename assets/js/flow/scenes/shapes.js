// Solid parts that more than one scene is built from.

import { TAU } from '../math.js';

const ringAt = ([x, y, z], radius, i, steps, axis) => {
  const a = (i / steps) * TAU;
  const [u, v] = [Math.cos(a) * radius, Math.sin(a) * radius];
  if (axis === 'y') return [x + u, y, z + v];
  if (axis === 'z') return [x + u, y + v, z];
  return [x, y + u, z + v];
};

export function ring(lines, centre, radius, width, color, alpha, { axis = 'y', steps = 40, ...options } = {}) {
  for (let i = 0; i < steps; i++) {
    lines.add(ringAt(centre, radius, i, steps, axis), ringAt(centre, radius, i + 1, steps, axis), width, color, alpha, options);
  }
}

// Upright cylinder with a lit top.
export function cylinder(faces, [x, y, z], radius, height, color, alpha, options = {}) {
  const steps = 28;
  const top = [x, y + height, z];
  for (let i = 0; i < steps; i++) {
    const [a, b] = [ringAt([x, y, z], radius, i, steps, 'y'), ringAt([x, y, z], radius, i + 1, steps, 'y')];
    const shade = 0.75 + 0.5 * Math.max(0, Math.sin((i / steps) * TAU + 0.6));
    const [c, d] = [[b[0], y + height, b[2]], [a[0], y + height, a[2]]];
    faces.quad([a, b, c, d], color.map((v) => v * shade), alpha, { from: y, ...options });
    faces.quad([d, c, top, top], color.map((v) => v * 1.5), alpha, { from: y, ...options });
  }
}
