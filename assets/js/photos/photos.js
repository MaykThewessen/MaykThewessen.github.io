// Draws the photographs of the page on one fixed canvas. The <img> elements
// in the document are the source: the browser picks the width that fits the
// screen. The smallest width stands in while the sharp one comes in. Everything
// follows the scroll position, and the loop sleeps while the page stands still.

import { makeProgram } from '../flow/gl.js';
import { clamp, lerp, smooth } from '../flow/math.js';
import { locate, measure } from '../flow/timeline.js';
import { SHADES, flatFragment, flatVertex, reliefFragment, reliefVertex } from './shaders.js';

const ROWS_WIDE = 200; // points from top to bottom
const ROWS_NARROW = 230;
const NARROW = '(max-width: 860px)';
const MAX_RATIO = 2;
const MAX_PIXELS = 3840 * 2880; // the widest photographs hold no more
const SETTLE_MS = 200; // after the window has changed size
const FOLLOW_SECONDS = 0.13;
const RELIEF = 0.55;
const PUSH_IN = 0.1; // how much closer the camera comes while a photograph is read
const SHADE_MARGIN = 14; // CSS pixels
const DEPTH_WIDE = 0.6;
const DEPTH_STACKED = 0.75; // small text, and the text lies over the middle of the photograph
const SOFT_ACROSS = 0.42; // soft border of the shade, as a share of the window
const SOFT_DOWN = 0.2;
// Shares of the change in which the flat photographs come apart and close.
const APART = 0.24;
const TOGETHER = 0.78;

export class Photos {
  constructor(canvas) {
    this.canvas = canvas;
    this.sections = [...document.querySelectorAll('[data-scene]')];
    this.shadeBlocks = document.querySelectorAll('.topbar, .hero .intro-text, .scene:not(.hero) .copy');
    this.images = this.sections.map((section) => section.querySelector('.photo img'));
    this.photos = this.images.map(() => null);
    this.asked = new Set();
    this.latest = this.images.map(() => null); // the version asked for last, only that one counts
    this.narrow = window.matchMedia(NARROW);
    this.y = window.scrollY;
    this.abort = new AbortController();

    this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!this.gl) throw new Error('WebGL2 is not available');
    const { gl } = this;
    this.flat = makeProgram(gl, flatVertex, flatFragment);
    this.relief = makeProgram(gl, reliefVertex, reliefFragment);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    this.blank = this.makeTexture(new ImageData(1, 1));

    const { signal } = this.abort;
    // Fires again when the window changes and the browser picks another version.
    this.images.forEach((image, i) => image?.addEventListener('load', () => this.show(i, image), { signal }));
    const wake = () => this.play();
    window.addEventListener('scroll', wake, { passive: true, signal });
    window.addEventListener('resize', () => { this.resize(); this.chooseAgain(); }, { signal });
    document.addEventListener('visibilitychange', wake, { signal });
    this.observer = new ResizeObserver(() => this.remeasure());
    this.observer.observe(document.body);
    this.resize();
    this.load(locate(this.stops, this.y, this.height).from);
  }

  makeTexture(source) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  // Asks for a photograph once. The one after it follows when this one is in.
  load(index) {
    const image = this.images[index];
    if (!image || this.asked.has(image)) return;
    this.asked.add(image);
    image.loading = 'eager';
    // The smallest version stands in until the sharp one is ready to draw.
    const standIn = new Image();
    standIn.onload = () => this.show(index, standIn);
    standIn.src = image.parentElement.querySelector('source').srcset.split(' ')[0];
    if (image.complete && image.naturalWidth) this.show(index, image);
  }

  async show(index, image) {
    const sharp = image === this.images[index];
    const source = image.currentSrc;
    if (sharp ? this.latest[index] === source : this.photos[index]) return;
    if (sharp) this.latest[index] = source;
    const pixels = await this.decode(image);
    if (this.stopped || (sharp ? this.latest[index] !== source : this.photos[index])) return;
    const [x, y] = getComputedStyle(this.images[index]).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    if (this.photos[index]) this.gl.deleteTexture(this.photos[index].texture);
    this.photos[index] = { texture: this.makeTexture(pixels), aspect: image.naturalWidth / image.naturalHeight, focus: [x, 1 - y] };
    pixels.close?.();
    this.play();
    if (sharp) this.load(index + 1);
  }

  // Decodes away from the page, so that scrolling goes on meanwhile. The file
  // comes from the cache. When it is not there any more, the element will do.
  async decode(image) {
    try {
      const file = await (await fetch(image.currentSrc, { cache: 'force-cache' })).blob();
      return await createImageBitmap(file, { imageOrientation: 'flipY' });
    } catch {
      await image.decode();
      return image;
    }
  }

  // Safari only looks for a wider version when it is asked to.
  chooseAgain() {
    clearTimeout(this.choosing);
    this.choosing = setTimeout(() => {
      for (const version of document.querySelectorAll('.photo > *')) version.sizes = version.sizes;
    }, SETTLE_MS);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = this.canvas.clientHeight;
    this.ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO, Math.sqrt(MAX_PIXELS / (this.width * this.height)));
    this.canvas.width = Math.round(this.width * this.ratio);
    this.canvas.height = Math.round(this.height * this.ratio);
    this.remeasure();
  }

  remeasure() {
    this.stops = measure(this.sections);
    this.play();
  }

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
    document.documentElement.classList.remove('drawn');
  }

  frame(now) {
    this.running = false;
    if (this.stopped || document.hidden) return;
    const dt = this.last === null ? 0.016 : Math.min(now - this.last, 50) / 1000;
    this.last = now;
    const goal = window.scrollY;
    this.y += (goal - this.y) * (1 - Math.exp(-dt / FOLLOW_SECONDS));
    if (Math.abs(goal - this.y) < 0.2 || Math.abs(goal - this.y) > this.height * 3) this.y = goal;

    const place = locate(this.stops, this.y, this.height);
    this.load(place.from);
    this.load(place.to);
    this.draw(place);
    if (this.y === goal) return; // sleep until the next scroll
    this.running = true;
    requestAnimationFrame((next) => this.frame(next));
  }

  // The part of a photograph that fills the window, like object-fit: cover.
  crop(photo, local) {
    if (!photo) return [1, 1, 0, 0];
    const fit = this.width / this.height / photo.aspect;
    const zoom = 1 - PUSH_IN * local;
    const scale = [Math.min(1, fit) * zoom, Math.min(1, 1 / fit) * zoom];
    return [...scale, ...photo.focus.map((f, i) => f * (1 - scale[i]))];
  }

  draw({ from, to, mix, localFrom, localTo }) {
    const { gl, canvas } = this;
    const [a, b] = [this.photos[from], to === from ? null : this.photos[to]];
    if (a && !this.drawn) {
      this.drawn = true;
      document.documentElement.classList.add('drawn');
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!a && !b) return;

    const shared = {
      uViewport: [canvas.width, canvas.height],
      uPhotoA: 0, uPhotoB: 1, uLoaded: [a ? 1 : 0, b ? 1 : 0],
      uCropA: this.crop(a, localFrom), uCropB: this.crop(b, localTo),
      ...this.shades(),
    };
    [a, b].forEach((photo, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, photo?.texture ?? this.blank);
    });

    if (mix > 0 && mix < 1) {
      const rows = this.narrow.matches ? ROWS_NARROW : ROWS_WIDE;
      const grid = [Math.round((rows * this.width) / this.height), rows];
      const flying = clamp((mix - APART * 0.4) / (TOGETHER + 0.1 - APART * 0.4));
      this.use(this.relief, {
        ...shared, uGrid: grid, uMix: flying, uRelief: RELIEF,
        uRound: smooth(0, 0.25, flying) * (1 - smooth(0.75, 1, flying)),
      });
      gl.drawArrays(gl.POINTS, 0, grid[0] * grid[1]);
    }
    const stayA = 1 - clamp(mix / APART);
    const stayB = clamp((mix - TOGETHER) / (1 - TOGETHER));
    if (stayA > 0 || stayB > 0) {
      this.use(this.flat, { ...shared, uStayA: stayA, uStayB: stayB });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  // Next to the picture the shade falls in from the left edge while a text
  // arrives. On a phone it hangs from the top on the first screen, and below
  // that it stands on the bottom edge, up to the top of the text.
  shades() {
    const { width, height, ratio } = this;
    const [shades, veils] = [new Float32Array(SHADES * 4).fill(-1e6), new Float32Array(SHADES)];
    const stacked = this.narrow.matches;
    this.shadeBlocks.forEach((block, i) => {
      const box = block.getBoundingClientRect();
      const fromTop = block.matches('.topbar, .hero *');
      const soft = (stacked || fromTop ? SOFT_DOWN : SOFT_ACROSS) * (stacked || fromTop ? height : width);
      let shade;
      if (block.matches('.topbar') || (stacked && fromTop)) shade = [0, -1, box.bottom + SHADE_MARGIN - height];
      else {
        const here = smooth(height * 1.5, height, box.top) * smooth(-height * 0.4, 0, box.bottom);
        const reach = stacked ? height - box.top + SHADE_MARGIN : box.right * (block.closest('.hero') ? 1 : 0.75);
        shade = [stacked ? 0 : 1, stacked ? 1 : 0, lerp(-soft, reach, here)];
      }
      shades.set([shade[0], shade[1], shade[2] * ratio, soft * ratio], i * 4);
      veils[i] = block.closest('.pale') ? 1 : 0;
    });
    return { uShade: shades, uVeil: veils, uDepth: stacked ? DEPTH_STACKED : DEPTH_WIDE };
  }

  use({ program, uniforms }, values) {
    const { gl } = this;
    gl.useProgram(program);
    for (const [name, value] of Object.entries(values)) {
      const at = uniforms[name];
      if (at === undefined) continue;
      if (name.startsWith('uPhoto')) gl.uniform1i(at, value);
      else if (typeof value === 'number') gl.uniform1f(at, value);
      else if (name === 'uShade') gl.uniform4fv(at, value);
      else if (name === 'uVeil') gl.uniform1fv(at, value);
      else gl[`uniform${value.length}fv`](at, value);
    }
  }
}
