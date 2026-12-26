// Small maths helpers shared by the scene builders and the engine.

export const TAU = Math.PI * 2;
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const gauss = (x, mean, width) => Math.exp(-(((x - mean) / width) ** 2));

// Seeded generator, so the composition is the same on every visit.
export function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const NEAR = 0.3;
const FAR = 160;

// Column-major view-projection matrix. `shift` moves the vanishing point in
// normalised device coordinates, which places the subject beside the text.
export function viewProjection({ eye, target, tanY, shift }, aspect) {
  const back = unit(sub(eye, target));
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const fx = 1 / (tanY * aspect);
  const fy = 1 / tanY;
  const zz = (FAR + NEAR) / (NEAR - FAR);
  const zw = (2 * FAR * NEAR) / (NEAR - FAR);
  const m = new Float32Array(16);
  for (let c = 0; c < 3; c++) {
    m[c * 4] = fx * right[c] - shift[0] * back[c];
    m[c * 4 + 1] = fy * up[c] - shift[1] * back[c];
    m[c * 4 + 2] = zz * back[c];
    m[c * 4 + 3] = -back[c];
  }
  const e = [-dot(right, eye), -dot(up, eye), -dot(back, eye)];
  m[12] = fx * e[0] - shift[0] * e[2];
  m[13] = fy * e[1] - shift[1] * e[2];
  m[14] = zz * e[2] + zw;
  m[15] = -e[2];
  return m;
}

// Project a world point to normalised device coordinates plus depth.
export function project(m, [x, y, z]) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    w,
  ];
}
