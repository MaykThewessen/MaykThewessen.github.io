// Writers for points, lines and faces. A scene fills these on the CPU once;
// the GPU animates them afterwards.

// How a vertex moves. The values are shared with the shaders.
export const KIND = {
  STILL: 0,
  WAVE: 1, // d: glint share, height
  WIND: 2, // d: path length, speed, phase, wobble
  SPAN: 3, // d: vector to the far end, speed class + phase
  YEAR: 4, // d: day of the year 0..1
  LANE: 5, // p: phase, start height, end height. d: z, speed, start x, end x
  CELL: 6, // p: place in the battery. d: hour in, hour out, z on the ribbon
  DAY: 7, // p: hour, height above the ribbon, z
  ZONE: 8, // d: zone, -, -, drift speed
  ROTOR: 9, // d: hub, phase
  MODULE: 10, // d: charge level at which it lights, idle brightness
  DISPATCH: 11, // d: hour
  PLAYHEAD: 12,
  RACK: 13, // d: height share, phase
  TRACE: 14, // d: -, phase
  TRACK: 15, // d: vector to the far end, speed class + phase
  DUPLEX: 16, // as TRACK; a negative d.w runs back in the second half of the scene
  SCOPE: 17, // d: 0 for the switch node voltage or 1 for the inductor current, height
  PHASE: 18, // d: phase angle, height
  SUN: 19, // d: first hour, hours that pass, half width and height of its path
  PANEL: 20, // d: first hour, hours that pass, glint phase
  HOURLY: 21, // d: first hour, hours that pass, own hour
};

export const SAG = 0.05; // the same share of the span as in the shader
const SIZE_STEP = 16; // point size travels in the fraction of the kind

// Seen from above and in front, what lies further back also stands higher.
const riseInWorld = (pos, data, i) => pos[i + 1] - pos[i + 2] * 0.55;

export class Points {
  constructor(count) {
    this.count = count;
    this.pos = new Float32Array(count * 4);
    this.data = new Float32Array(count * 4);
    this.color = new Uint8Array(count * 4);
    this.length = 0;
  }

  get left() {
    return this.count - this.length;
  }

  // size runs from 0 to 16, alpha from 0 to 1.
  add(kind, x, y, z, size, color, alpha, d0 = 0, d1 = 0, d2 = 0, d3 = 0) {
    if (this.length >= this.count) return;
    const i = this.length++ * 4;
    this.pos.set([x, y, z, kind + Math.min(size, SIZE_STEP - 0.1) / SIZE_STEP], i);
    this.data.set([d0, d1, d2, d3], i);
    this.color.set([color[0], color[1], color[2], Math.round(Math.min(1, alpha) * 255)], i);
  }

  // Fill the remaining budget with fainter twins, then sort into columns from
  // left to right, and every column from bottom to top. Points with the same
  // number then hold the same place in every scene, so one picture bends into
  // the next instead of turning into a cloud.
  finish(random, sideOf, riseOf = riseInWorld) {
    const drawn = this.length;
    while (this.left > 0) {
      const from = Math.floor(random() * drawn) * 4;
      const to = this.length++ * 4;
      this.pos.copyWithin(to, from, from + 4);
      this.data.copyWithin(to, from, from + 4);
      this.color.copyWithin(to, from, from + 4);
      this.color[to + 3] *= 0.4;
    }
    const keyed = (keyOf) => Float32Array.from({ length: this.count }, (_, i) => keyOf(this.pos, this.data, i * 4));
    const [side, rise] = [keyed(sideOf), keyed(riseOf)];
    const order = Uint32Array.from(side, (_, i) => i).sort((a, b) => side[a] - side[b]);
    const column = Math.ceil(Math.sqrt(this.count));
    for (let i = 0; i < this.count; i += column) order.subarray(i, i + column).sort((a, b) => rise[a] - rise[b]);
    for (const name of ['pos', 'data', 'color']) {
      const source = this[name];
      const sorted = new source.constructor(source.length);
      order.forEach((from, to) => sorted.set(source.subarray(from * 4, from * 4 + 4), to * 4));
      this[name] = sorted;
    }
  }
}

export class Lines {
  constructor() {
    this.a = [];
    this.b = [];
    this.data = [];
    this.color = [];
    this.order = [];
  }

  get count() {
    return this.order.length;
  }

  // width is in hundredths of a world unit, negative for a tapered end.
  add(a, b, width, color, alpha, { kind = KIND.STILL, data = [0, 0, 0, 0], order = 0 } = {}) {
    this.a.push(...a, kind);
    this.b.push(...b, width);
    this.data.push(...data);
    this.color.push(...color, Math.round(Math.min(1, alpha) * 255));
    this.order.push(order);
  }

  path(points, width, color, alpha, options = {}) {
    for (let i = 1; i < points.length; i++) this.add(points[i - 1], points[i], width, color, alpha, options);
  }

  box([x0, y0, z0], [x1, y1, z1], width, color, alpha, options = {}) {
    const c = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
    for (const [u, v] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      this.add(c(0, u, v), c(1, u, v), width, color, alpha, options);
      this.add(c(u, 0, v), c(u, 1, v), width, color, alpha, options);
      this.add(c(u, v, 0), c(u, v, 1), width, color, alpha, options);
    }
  }

  // A hanging conductor between two points.
  span(a, b, width, color, alpha, options = {}, steps = 10) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - length * SAG * 4 * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ];
    this.path(Array.from({ length: steps + 1 }, (_, i) => at(i / steps)), width, color, alpha, options);
  }
}

export class Faces {
  constructor() {
    this.pos = [];
    this.data = [];
    this.color = [];
    this.rest = [];
  }

  get count() {
    return this.rest.length / 2;
  }

  vertex([x, y, z], color, alpha, { kind = KIND.STILL, data = [0, 0, 0, 0], from = y, glow = 0 }) {
    this.pos.push(x, y, z, kind);
    this.data.push(...data);
    this.color.push(...color, Math.round(alpha * 255));
    this.rest.push(from, glow);
  }

  // corners in order around the quad; colour and alpha may differ per corner.
  quad(corners, colors, alphas, options = {}) {
    const color = Array.isArray(colors[0]) ? colors : [colors, colors, colors, colors];
    const alpha = Array.isArray(alphas) ? alphas : [alphas, alphas, alphas, alphas];
    for (const i of [0, 1, 2, 0, 2, 3]) this.vertex(corners[i], color[i], alpha[i], options);
  }

  box([x0, y0, z0], [x1, y1, z1], color, alpha, options = {}) {
    const shade = (s) => color.map((v) => v * s);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, alpha, options);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], shade(0.75), alpha, options);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], shade(0.75), alpha, options);
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], shade(1.35), alpha, options);
  }
}
