// One canvas behind the page. It reads every [data-scene] section in the
// document, and moves a single set of points from scene to scene on scroll.

import { Faces, Lines, Points } from './geometry.js';
import { Film } from './film.js';
import { bindAttribute, makeBuffer, makeProgram } from './gl.js';
import { Labels } from './labels.js';
import { clamp, lerp, lerp3, makeRandom, project, smooth, viewProjection } from './math.js';
import {
  QUIET_BLOCKS, faceFragment, faceVertex, glowFragment,
  lineFragment, lineVertex, pointFragment, pointVertex, screenVertex,
} from './shaders.js';
import { locate, measure } from './timeline.js';

// One point per quarter-hour of a year, one per half-hour on small screens.
const POINTS_WIDE = 365 * 96;
const POINTS_NARROW = 365 * 48;
const NARROW = '(max-width: 860px)'; // fewer points
// Picture above the text instead of next to it. The same query as in flow.css.
const STACKED = '(max-width: 860px) and (min-height: 561px), (max-width: 860px) and (orientation: portrait)';
const MAX_RATIO_WIDE = 1.75;
const MAX_RATIO_NARROW = 2;
const MAX_CANVAS_PIXELS = 5.2e6;
const FOLLOW_SECONDS = 0.13; // how long the picture trails the scroll bar
const IGNITION_SECONDS = 2.6;
const QUIET_MARGIN = 14;
const QUIET_EDGE = 170;
const QUIET_EDGE_SHARE = 0.118; // of the width, on small windows
const QUIET_EDGE_STACKED = 68;
const QUIET_FLOOR = 0.05;
const QUIET_FLOOR_STACKED = 0.01; // here long texts scroll right over the picture
const NIGHT_ENDS = 0.25; // share of the sunrise
const HASTE_TO_REST = 1.7; // the picture is gone before the reading parts are up
const MAX_POINT = 26; // CSS pixels
const MAX_LINE = 60;
const SLOW_FRAME_MS = 38; // power saving caps displays at 30 fps, that is not slowness
const SLOW_FRAMES_ALLOWED = 45;

// Where the subject of a scene sits, as centre and share of the viewport.
const REGION_WIDE = { x: 0.39, y: 0.0, w: 0.6, h: 0.86 };
const REGION_STACKED = { x: 0, y: 0.42, w: 0.98, h: 0.46 };

// A scene may bring its own region, or take the full window. The shift is a
// lens shift: it moves the horizon without tilting anything upright.
function frameCamera({ eye, target, half, full, region, shift }, aspect, wide) {
  const place = region ?? (wide ? REGION_WIDE : REGION_STACKED);
  const distance = Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]);
  if (full) return { eye, target, tanY: half[1] / distance / 1.6, shift: shift ?? [0, 0], reach: 1 };
  const tanY = Math.max(half[1] / place.h, half[0] / (place.w * aspect)) / distance;
  return { eye, target, tanY, shift: [place.x, place.y], reach: place.w };
}

export class Flow {
  // builders: the scene functions this page uses, by the name in data-scene.
  constructor(canvas, builders, { onReadout, onScene } = {}) {
    this.canvas = canvas;
    this.builders = builders;
    this.onReadout = onReadout;
    this.onScene = onScene;
    this.sections = [...document.querySelectorAll('[data-scene]')];
    this.quietBlocks = [...document.querySelectorAll('[data-quiet]')];
    this.dawn = document.querySelector('[data-dawn]');
    this.narrow = window.matchMedia(NARROW);
    this.stacked = window.matchMedia(STACKED);
    this.light = window.matchMedia('(prefers-color-scheme: light)');
    this.scenes = new Map();
    this.time = 0;
    this.slowFrames = 0;
    this.quality = 1;
    this.y = window.scrollY;
    this.running = false;
    this.abort = new AbortController();

    this.gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('WebGL2 is not available');
    this.setUpPrograms();
    this.labels = new Labels(canvas.parentElement);
    this.listen();
    this.resize();
    this.sceneAt(locate(this.stops, this.y, this.height).from);
    this.play();
    this.buildAhead();
  }

  setUpPrograms() {
    const { gl } = this;
    this.pointProgram = makeProgram(gl, pointVertex, pointFragment);
    this.lineProgram = makeProgram(gl, lineVertex, lineFragment);
    this.faceProgram = makeProgram(gl, faceVertex, faceFragment);
    this.glowProgram = makeProgram(gl, screenVertex, glowFragment);
    this.film = new Film(gl);
    this.pointArray = gl.createVertexArray();
    this.emptyArray = gl.createVertexArray();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  listen() {
    const { signal } = this.abort;
    const wake = () => this.play();
    window.addEventListener('scroll', wake, { passive: true, signal });
    window.addEventListener('resize', () => this.resize(), { signal });
    document.addEventListener('visibilitychange', wake, { signal });
    this.light.addEventListener('change', wake, { signal });
    this.narrow.addEventListener('change', () => this.rebuild(), { signal });
    // Fonts and opened <details> change the height of the page.
    this.observer = new ResizeObserver(() => this.remeasure());
    this.observer.observe(document.body);
  }

  resize() {
    const [width, height] = [window.innerWidth, this.canvas.clientHeight];
    this.width = width;
    this.height = height;
    const cap = this.narrow.matches ? MAX_RATIO_NARROW : MAX_RATIO_WIDE;
    const budget = Math.sqrt(MAX_CANVAS_PIXELS / (this.width * this.height));
    const best = Math.min(window.devicePixelRatio || 1, cap, budget);
    this.ratio = Math.min(best, Math.max(1, best * this.quality)); // never blurrier than one to one
    this.canvas.width = Math.round(this.width * this.ratio);
    this.canvas.height = Math.round(this.height * this.ratio);
    this.film.resize(this.canvas.width, this.canvas.height);
    this.remeasure();
  }

  remeasure() {
    this.stops = measure(this.sections);
    this.play();
  }

  // ---- scenes ---------------------------------------------------------

  sceneAt(index) {
    const name = this.stops[index].name;
    if (!this.scenes.has(name)) this.scenes.set(name, this.build(name));
    return this.scenes.get(name);
  }

  build(name) {
    const { gl } = this;
    const points = new Points(this.narrow.matches ? POINTS_NARROW : POINTS_WIDE);
    const lines = new Lines();
    const faces = new Faces();
    const random = makeRandom(name.length * 7919 + 17);
    const scene = this.builders[name]({ points, lines, faces, random });
    points.finish(random, scene.side, scene.rise);

    scene.count = points.count;
    scene.points = [points.pos, points.data, points.color].map((data) => makeBuffer(gl, data));
    scene.lineCount = lines.count;
    scene.lineArray = this.vertexArray([
      [lines.a, 4], [lines.b, 4], [lines.data, 4], [lines.color, 4, true], [lines.order, 1],
    ], 1);
    scene.faceCount = faces.count;
    scene.faceArray = this.vertexArray([[faces.pos, 4], [faces.data, 4], [faces.color, 4, true], [faces.rest, 2]], 0);
    return scene;
  }

  vertexArray(attributes, divisor) {
    const { gl } = this;
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    attributes.forEach(([values, size, bytes], location) => {
      const data = bytes ? Uint8ClampedArray.from(values) : Float32Array.from(values);
      bindAttribute(gl, location, makeBuffer(gl, data), size, { bytes, divisor });
    });
    gl.bindVertexArray(null);
    return array;
  }

  // Build the remaining scenes one at a time while the browser is idle.
  buildAhead() {
    const idle = window.requestIdleCallback ?? ((work) => setTimeout(work, 60));
    const next = this.stops.findIndex(({ name }) => !this.scenes.has(name));
    if (next < 0 || this.stopped) return;
    idle(() => {
      if (this.stopped) return;
      this.sceneAt(next);
      this.buildAhead();
    });
  }

  rebuild() {
    this.scenes.clear();
    this.labels.remove();
    this.labels = new Labels(this.canvas.parentElement);
    this.boundPair = null;
    this.resize();
    this.buildAhead();
  }

  bindPoints(a, b) {
    const { gl } = this;
    gl.bindVertexArray(this.pointArray);
    if (this.boundPair?.[0] === a && this.boundPair?.[1] === b) return;
    a.points.forEach((buffer, i) => bindAttribute(gl, i * 2, buffer, 4, { bytes: i === 2 }));
    b.points.forEach((buffer, i) => bindAttribute(gl, i * 2 + 1, buffer, 4, { bytes: i === 2 }));
    this.boundPair = [a, b];
  }

  // ---- frame loop -----------------------------------------------------

  play() {
    if (this.running || this.stopped || document.hidden) return;
    this.running = true;
    this.last = null;
    requestAnimationFrame((now) => this.frame(now));
  }

  stop() {
    this.stopped = true;
    this.abort.abort();
    this.observer.disconnect();
    this.labels.remove();
  }

  frame(now) {
    if (this.stopped || document.hidden) {
      this.running = false;
      return;
    }
    const elapsed = this.last === null ? 16 : now - this.last;
    this.last = now;
    this.watchSpeed(elapsed);
    const dt = Math.min(elapsed, 50) / 1000;
    this.time += dt;

    const goal = window.scrollY;
    this.y += (goal - this.y) * (1 - Math.exp(-dt / FOLLOW_SECONDS));
    if (Math.abs(goal - this.y) < 0.2) this.y = goal;
    if (Math.abs(goal - this.y) > this.height * 3) this.y = goal; // anchor jump

    const place = locate(this.stops, this.y, this.height);
    const a = this.sceneAt(place.from);
    const b = this.sceneAt(place.to);
    this.onScene?.(this.stops[place.mix > 0.5 ? place.to : place.from].name, place);
    this.draw(a, b, place);

    // Nothing to see and nothing to follow: sleep until the next scroll.
    const asleep = this.y === goal && ((a.empty && place.mix === 0) || (a.empty && b.empty));
    if (asleep) {
      this.running = false;
      return;
    }
    requestAnimationFrame((next) => this.frame(next));
  }

  // Lower the resolution when the device cannot keep up.
  watchSpeed(elapsed) {
    if (elapsed > 200) return;
    this.slowFrames = Math.max(0, this.slowFrames + (elapsed > SLOW_FRAME_MS ? 1 : -0.5));
    if (this.slowFrames > SLOW_FRAMES_ALLOWED && this.ratio > 1) {
      this.quality *= 0.8;
      this.slowFrames = 0;
      this.resize();
    }
  }

  draw(a, b, { from, to, mix, localFrom, localTo }) {
    const { gl, width, height } = this;
    const wide = !this.stacked.matches;
    const aspect = width / height;
    const eased = smooth(0, 1, mix);
    const camA = frameCamera(a.view(localFrom, wide), aspect, wide);
    const camB = frameCamera(b.view(localTo, wide), aspect, wide);
    const matrix = viewProjection({
      eye: lerp3(camA.eye, camB.eye, eased),
      target: lerp3(camA.target, camB.target, eased),
      tanY: lerp(camA.tanY, camB.tanY, eased),
      shift: lerp3(camA.shift, camB.shift, eased),
    }, aspect);
    const pixels = this.canvas.height / 2 / lerp(camA.tanY, camB.tanY, eased);
    const day = b.dayAt && mix > 0 ? b.dayAt(localTo) : a.dayAt?.(localFrom);

    const shared = {
      uView: matrix, uTime: this.time, uPixels: pixels,
      ...(day && { uHour: day.hour, uCharge: day.charge, uDay: day.heights }),
      uViewport: [this.canvas.width, this.canvas.height],
      uMix: b.empty ? Math.min(1, mix * HASTE_TO_REST) : mix, uFront: this.columns(camA, camB, eased),
      ...this.pageUniforms(),
    };

    this.film.begin();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const ignite = clamp(this.time / IGNITION_SECONDS);
    const passes = [{ scene: a, local: localFrom, arriving: 0 }];
    if (mix > 0 && b !== a) passes.push({ scene: b, local: localTo, arriving: 1 });

    this.drawGlow(a.glowAt?.(localFrom) ?? a.glow, b.glowAt?.(localTo) ?? b.glow, eased, matrix, pixels, shared, ignite);
    for (const pass of passes) this.drawFaces(pass, shared);
    gl.depthMask(false);
    for (const pass of passes) this.drawLines(pass, shared, ignite);
    if (!(a.empty && b.empty)) this.drawPoints(a, b, mix, localFrom, localTo, shared, ignite);
    this.film.end(lerp3(...[from, to].map((i) => this.stops[i].night), eased));

    const presence = { a: 1 - smooth(0, 0.35, mix), b: smooth(0.6, 1, mix) };
    this.labels.place([
      { scene: a, presence: presence.a, local: localFrom },
      ...(a === b ? [] : [{ scene: b, presence: presence.b, local: localTo }]),
    ], matrix, width, height, this.quietBoxes(), (y) => this.nightAt(y));
    if (a.dayAt && mix < 0.5) this.onReadout?.(day);
  }

  // The pixel columns between which the picture stands. A change of scene
  // sweeps over them from left to right.
  columns(camA, camB, eased) {
    const middle = lerp(camA.shift[0], camB.shift[0], eased);
    const half = lerp(camA.reach, camB.reach, eased);
    return [middle - half, middle + half].map((x) => (clamp(x, -1, 1) * 0.5 + 0.5) * this.canvas.width);
  }

  // Text blocks on or near the screen.
  quietBoxes() {
    return this.quietBlocks
      .map((block) => block.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.bottom > -QUIET_EDGE && box.top < this.height + QUIET_EDGE);
  }

  // 1 at night, 0 where the sky is too light for the words in the picture.
  nightAt(y) {
    if (!this.dawn || !this.light.matches) return 1;
    const { top, height } = this.dawn.getBoundingClientRect();
    return 1 - smooth(top, top + height * NIGHT_ENDS, y);
  }

  // Everything the shaders need to know about the text on the page.
  pageUniforms() {
    const { width, height, ratio } = this;
    const stacked = this.stacked.matches;
    const quiet = new Float32Array(QUIET_BLOCKS * 4).fill(-1e5);
    this.quietBoxes().slice(0, QUIET_BLOCKS).forEach((box, i) => quiet.set([
      (box.left + box.width / 2) * ratio, (height - box.top - box.height / 2) * ratio,
      (box.width / 2 + QUIET_MARGIN) * ratio, (box.height / 2 + QUIET_MARGIN) * ratio,
    ], i * 4));
    let dawn = [-2, -1];
    if (this.dawn) {
      const box = this.dawn.getBoundingClientRect();
      dawn = [(height - box.top) * ratio, (height - box.bottom) * ratio];
      if (dawn[0] === dawn[1]) dawn[1] -= 1;
    }
    return {
      uQuiet: quiet, uQuietFloor: stacked ? QUIET_FLOOR_STACKED : QUIET_FLOOR, uQuietEdge: (stacked ? QUIET_EDGE_STACKED : Math.min(QUIET_EDGE, width * QUIET_EDGE_SHARE)) * ratio,
      uClearText: stacked ? 1 : 0, uDawn: dawn, uDaylight: this.light.matches ? 1 : 0,
    };
  }

  use({ program, uniforms }, values) {
    const { gl } = this;
    gl.useProgram(program);
    for (const [name, value] of Object.entries(values)) {
      const at = uniforms[name];
      if (at === undefined) continue;
      if (typeof value === 'number') gl.uniform1f(at, value);
      else if (name === 'uView') gl.uniformMatrix4fv(at, false, value);
      else if (name === 'uQuiet') gl.uniform4fv(at, value);
      else if (name === 'uDay') gl.uniform1fv(at, value);
      else gl[`uniform${value.length}fv`](at, value);
    }
  }

  drawGlow(a, b, mix, matrix, pixels, shared, ignite) {
    const { gl } = this;
    const alpha = lerp(a.alpha, b.alpha, mix) * ignite;
    if (alpha < 0.004) return;
    const [x, y, w] = project(matrix, lerp3(a.at, b.at, mix));
    const radius = lerp3(a.radius, b.radius, mix).map((r) => (r * pixels) / Math.max(1, w));
    this.use(this.glowProgram, {
      ...shared,
      uGlow: [(x * 0.5 + 0.5) * this.canvas.width, (y * 0.5 + 0.5) * this.canvas.height, ...radius],
      uGlowColor: [...lerp3(a.color, b.color, mix).map((v) => v / 255), alpha],
    });
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }

  drawFaces({ scene, local, arriving }, shared) {
    if (!scene.faceCount) return;
    const { gl } = this;
    this.use(this.faceProgram, { ...shared, uArriving: arriving, uLocalLine: local });
    gl.bindVertexArray(scene.faceArray);
    gl.drawArrays(gl.TRIANGLES, 0, scene.faceCount);
  }

  drawLines({ scene, local, arriving }, shared, ignite) {
    if (!scene.lineCount) return;
    const { gl, ratio } = this;
    this.use(this.lineProgram, {
      ...shared, uReveal: ignite, uArriving: arriving, uLocalLine: local,
      uMaxWidth: (scene.maxLine ?? MAX_LINE) * ratio,
    });
    gl.bindVertexArray(scene.lineArray);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.lineCount);
  }

  drawPoints(a, b, mix, localFrom, localTo, shared, ignite) {
    const { gl } = this;
    this.use(this.pointProgram, {
      ...shared, uLocal: [localFrom, localTo], uTotal: a.count, uIgnite: ignite, uMaxSize: lerp(a.maxPoint ?? MAX_POINT, b.maxPoint ?? MAX_POINT, mix) * this.ratio,
    });
    this.bindPoints(a, b);
    gl.drawArrays(gl.POINTS, 0, a.count);
  }
}
