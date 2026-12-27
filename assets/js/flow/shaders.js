// GLSL for the three passes: surfaces, lines and points. They share pose(),
// which turns a stored vertex into its position at this moment.

import { KIND, SAG } from './geometry.js';

const kinds = Object.entries(KIND)
  .map(([name, id]) => `const int ${name} = ${id};`)
  .join('\n');

export const DAY_SAMPLES = 97;
export const QUIET_BLOCKS = 6;
const FRONT_TRAIL = '1.8';

const common = `#version 300 es
precision highp float;
precision highp int;
${kinds}
const float SAG = ${SAG};

uniform mat4 uView;
uniform float uTime;
uniform float uPixels;            // pixels per world unit at distance 1
uniform float uHour;              // playhead of the battery day
uniform float uCharge;            // state of charge at the playhead
uniform float uDay[${DAY_SAMPLES}]; // height of the day ribbon

float dayHeight(float hour) {
  float s = clamp(hour / 24.0, 0.0, 1.0) * float(${DAY_SAMPLES - 1});
  int i = int(min(s, float(${DAY_SAMPLES - 2})));
  return mix(uDay[i], uDay[i + 1], s - float(i));
}
float hourToX(float hour) { return (hour / 24.0 - 0.5) * 11.2; }

float swell(vec2 p) {
  return 0.15 * sin(p.x * 0.9 + p.y * 0.35 + uTime * 0.8)
       + 0.10 * sin(-p.x * 0.5 + p.y * 1.3 + uTime * 1.1)
       + 0.05 * sin(p.x * 2.3 + p.y * 2.1 - uTime * 1.7);
}

// One endless week of stylised prices, different for every zone.
float curve(float x, float zone) {
  float u = fract(x / 5.4);
  float day = floor(x / 5.4);
  float sun = 0.55 + 0.45 * sin(day * 2.4 + zone * 1.7);
  float morning = exp(-pow((u - 0.33) / 0.09, 2.0));
  float noon = exp(-pow((u - 0.55) / 0.12, 2.0));
  float evening = exp(-pow((u - 0.80) / 0.09, 2.0));
  return 0.45 * morning - 1.1 * sun * noon + 1.15 * evening + 0.35 * sin(x * 0.23 + zone * 2.0);
}

// One period of the boost stage: the switch conducts first, then lets go.
const float SCOPE_PERIOD = 4.0;
const float DUTY = 0.45;
float switchNode(float phase, float damping) {
  float high = smoothstep(DUTY, DUTY + 0.012, phase) * (1.0 - smoothstep(0.988, 1.0, phase));
  float since = phase - DUTY;
  float ring = since > 0.0 ? 1.0 : 0.35;
  if (since < 0.0) since = phase;
  return high + ring * mix(0.5, 0.12, damping) * exp(-since * mix(11.0, 45.0, damping)) * sin(since * 130.0);
}
float inductorCurrent(float phase) {
  return 0.3 + 0.7 * (phase < DUTY ? phase / DUTY : (1.0 - phase) / (1.0 - DUTY));
}

// Way of the sun between sunrise at 6 and sunset at 20: across, and height.
vec2 sunPath(float hour) {
  float a = clamp((hour - 6.0) / 14.0, 0.0, 1.0);
  return vec2(2.0 * a - 1.0, sin(a * 3.14159265));
}

vec3 spin(vec3 p, vec3 hub, float angle) {
  vec2 d = p.xy - hub.xy;
  float c = cos(angle), s = sin(angle);
  return vec3(hub.xy + vec2(c * d.x - s * d.y, s * d.x + c * d.y), p.z);
}

// p: stored position. d: data whose meaning depends on the kind.
// lit scales the brightness, tint.a blends the colour towards tint.rgb.
vec3 pose(int kind, vec3 p, vec4 d, float seed, float local, out float lit, out vec4 tint) {
  lit = 1.0;
  tint = vec4(0.0);
  if (kind == WAVE) {
    float h = swell(p.xz);
    p.y += h * d.y;
    float glint = smoothstep(0.10, 0.30, h + 0.12 * sin(uTime * 2.0 + seed * 90.0));
    lit = mix(0.55 + 1.6 * max(h, 0.0), 0.12 + 2.4 * glint, d.x);
  } else if (kind == WIND) {
    float t = fract(d.z + uTime * d.y);
    p.x += (t - 0.5) * d.x;
    p.y += 0.42 * sin(p.x * 0.30 + d.w) + 0.16 * sin(p.x * 0.83 + d.w * 2.0);
    lit = smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.7, t);
  } else if (kind == SPAN) {
    float speed = floor(d.w) * 0.01;
    float t = fract(d.w + uTime * speed);
    p += d.xyz * t;
    p.y -= length(d.xyz) * SAG * 4.0 * t * (1.0 - t);
  } else if (kind == YEAR) {
    float sweep = exp(-pow((d.x - local * 1.1 + 0.05) * 26.0, 2.0));
    lit = 0.75 + 2.2 * sweep;
    tint = vec4(1.0, 0.95, 0.9, 0.55 * sweep);
  } else if (kind == LANE) {
    float t = fract(p.x + uTime * d.y);
    float bend = smoothstep(0.06, 0.94, t);
    p = vec3(mix(d.z, d.w, t), mix(p.y, p.z, bend) + 0.05 * sin(t * 14.0 + seed * 40.0), d.x);
    lit = smoothstep(0.0, 0.05, t);
  } else if (kind == CELL) {
    float lead = 0.4 + 0.9 * fract(seed * 131.0);  // spreads the stream
    float inside = smoothstep(d.x - lead, d.x + 0.2, uHour);
    float sold = smoothstep(d.y - 0.5, d.y - 0.4 + lead, uHour);
    float jx = 0.5 * (fract(seed * 57.0) + fract(seed * 173.0) - 1.0), jy = fract(seed * 91.0);
    float hIn = d.x + jx * 1.6, hOut = d.y + jx * 1.6;
    vec3 valley = vec3(hourToX(hIn), dayHeight(hIn) + 0.05 + 0.32 * jy * jy, d.z);
    vec3 peak = vec3(hourToX(hOut), dayHeight(hOut) - 0.03 - 0.55 * jy * jy, d.z);
    vec3 cell = p + 0.03 * vec3(sin(uTime + seed * 50.0), cos(uTime * 1.2 + seed * 70.0), 0.0);
    // Fall along the playhead first, then spread out over the modules.
    vec3 store = vec3(mix(valley.x, cell.x, smoothstep(0.45, 1.0, inside)), mix(valley.yz, cell.yz, smoothstep(0.0, 0.7, inside)));
    vec3 sale = vec3(mix(cell.x, peak.x, smoothstep(0.0, 0.55, sold)), mix(cell.yz, peak.yz, smoothstep(0.3, 1.0, sold)));
    p = sold > 0.0 ? sale : store;
    float moving = 4.0 * (inside * (1.0 - inside) + sold * (1.0 - sold));
    lit = 0.55 + 0.45 * inside + 0.9 * moving;
    tint = vec4(1.0, 0.72, 0.36, sold);
  } else if (kind == DAY) {
    float hour = mod(p.x + uTime * 0.35, 24.0);
    p = vec3(hourToX(hour), dayHeight(hour) + p.y, p.z);
    float near = exp(-pow((hour - uHour) * 1.1, 2.0));
    lit = (hour < uHour ? 1.0 : 0.38) + 1.4 * near;
    tint = vec4(1.0, 0.97, 0.9, 0.6 * near);
  } else if (kind == ZONE) {
    float x = p.x;
    if (d.w > 0.0) x = mod(x + 15.0 + uTime * d.w, 30.0) - 15.0;
    p = vec3(x, p.y + curve(x - uTime * 0.12, d.x), p.z);
    lit = smoothstep(-9.0, -3.5, x) * smoothstep(14.5, 10.0, x);
  } else if (kind == ROTOR) {
    p = spin(p, d.xyz, -uTime * 0.9 + d.w);
  } else if (kind == MODULE) {
    lit = smoothstep(d.x - 0.012, d.x + 0.012, uCharge);
    lit = mix(d.y, 1.0, lit);
  } else if (kind == DISPATCH) {
    lit = smoothstep(d.x - 0.15, d.x + 0.15, uHour);
  } else if (kind == PLAYHEAD) {
    p.x = hourToX(uHour);
    if (d.x > 0.5) p.y = dayHeight(uHour);
  } else if (kind == RACK) {
    float level = 0.52 + 0.42 * sin(uTime * 0.35 + d.y);
    lit = mix(0.10, 1.0, smoothstep(d.x - 0.03, d.x + 0.03, level));
  } else if (kind == TRACE) {
    p.y += 0.26 * tanh(3.5 * sin(p.x * 2.6 - uTime * 0.7 + d.y));
  } else if (kind == TRACK) {
    p += d.xyz * fract(d.w + uTime * floor(d.w) * 0.01);
  } else if (kind == DUPLEX) {
    float back = smoothstep(0.46, 0.60, local);
    float t = fract(abs(d.w) + uTime * floor(abs(d.w)) * 0.01);
    p += d.xyz * (d.w < 0.0 ? 1.0 - t : t);
    lit = d.w < 0.0 ? back : 1.0 - back;
  } else if (kind == SCOPE) {
    float phase = fract(p.x / SCOPE_PERIOD - uTime * 0.09);
    p.y += d.y * (d.x < 0.5 ? switchNode(phase, smoothstep(0.35, 0.75, local)) : inductorCurrent(phase));
  } else if (kind == PHASE) {
    float back = smoothstep(0.46, 0.60, local);
    float at = p.x * 2.1 + d.x;
    p.y += d.y * mix(sin(at - uTime * 1.5), sin(at + uTime * 1.5), back);
  } else if (kind == SUN) {
    p.xy += sunPath(d.x + d.y * local) * d.zw;
  } else if (kind == PANEL) {
    float sun = sunPath(d.x + d.y * local).y;
    float clouds = smoothstep(-0.9, 0.3, sin(p.x * 0.28 - p.z * 0.22 - uTime * 0.22) + 0.5 * sin(p.z * 0.6 + uTime * 0.13));
    float glint = pow(0.5 + 0.5 * sin(d.z * 40.0 + uTime * 0.7), 12.0);
    lit = 0.16 + sun * mix(0.25, 1.0, clouds) * (1.0 + 1.5 * glint);
  } else if (kind == HOURLY) {
    float now = d.x + d.y * local;
    lit = mix(0.14, 1.0, smoothstep(d.z - 0.1, d.z + 0.1, now)) + 0.6 * exp(-pow((d.z - now) * 2.0, 2.0));
  }
  return p;
}
`;

// How much of the picture stays visible next to text.
const quiet = `
uniform vec4 uQuiet[${QUIET_BLOCKS}];         // text blocks in pixels: centre and half size
uniform float uQuietFloor;        // brightness left behind the text
uniform float uQuietEdge;         // width of the soft border

float quiet(vec2 frag, float edge) {
  float dim = 1.0;
  for (int i = 0; i < ${QUIET_BLOCKS}; i++) {
    vec2 d = max(abs(frag - uQuiet[i].xy) - uQuiet[i].zw, 0.0);
    dim = min(dim, mix(uQuietFloor, 1.0, smoothstep(0.0, 1.0, length(d) / edge)));
  }
  return dim;
}
`;

// A change of scene is a front that runs over the picture from left to right.
// The old scene still stands to the right of it, the new one stands to the
// left, and only the strip in between is on the move.
const front = `
uniform float uMix;
uniform vec2 uFront;              // pixel columns where the front starts and ends
const float TRAIL = ${FRONT_TRAIL};       // the higher, the narrower the moving strip

float passage(float x) {
  float order = clamp((x - uFront.x) / (uFront.y - uFront.x), 0.0, 1.0);
  return clamp(uMix * (1.0 + TRAIL) - order * TRAIL, 0.0, 1.0);
}
`;

// The part of a line or face that is there. Old and new overlap for a while.
const share = `
uniform float uArriving;          // 1 for the new scene, 0 for the old one
float share(float x) {
  float s = passage(x);
  return uArriving > 0.5 ? smoothstep(0.3, 0.8, s) : 1.0 - smoothstep(0.2, 0.7, s);
}
float grown(float x) { return uArriving > 0.5 ? smoothstep(0.2, 1.0, passage(x)) : 1.0; }
`;

// How light turns into ink where the page is bright.
const ink = `
uniform vec2 uDawn;               // pixel rows between which night turns into day
uniform float uDaylight;          // 1 when the reading parts are light

// Additive light at night, ordinary ink by day, in one blend mode.
float daylight() { return uDaylight * smoothstep(uDawn.x, uDawn.y, gl_FragCoord.y); }

vec4 paint(vec3 rgb, float alpha) {
  float day = daylight();
  rgb = mix(rgb, rgb * rgb * 0.45, day);
  return vec4(rgb * alpha, alpha * day);
}
`;

// ---- points: every point travels between two scenes --------------------

export const pointVertex =
  common +
  `
layout(location=0) in vec4 aPosA;
layout(location=1) in vec4 aPosB;
layout(location=2) in vec4 aDataA;
layout(location=3) in vec4 aDataB;
layout(location=4) in vec4 aColorA;
layout(location=5) in vec4 aColorB;

uniform vec2 uLocal;
uniform float uTotal;
uniform float uIgnite;
uniform float uMaxSize;
uniform vec2 uViewport;
out vec4 vColor;
${quiet}
${front}

void main() {
  float seed = fract(float(gl_VertexID) * 0.61803399);
  float rank = float(gl_VertexID) / uTotal;
  float order = mix(rank, fract(seed * 13.0), 0.3);
  float litA, litB;
  vec4 tintA, tintB;
  vec3 a = pose(int(aPosA.w), aPosA.xyz, aDataA, seed, uLocal.x, litA, tintA);
  vec3 b = pose(int(aPosB.w), aPosB.xyz, aDataB, seed, uLocal.y, litB, tintB);

  // A point leaves when the front passes the column where it stands.
  vec4 stand = uView * vec4(a, 1.0);
  float m = passage((stand.x / max(stand.w, 0.1) * 0.5 + 0.5) * uViewport.x);
  m = m * m * (3.0 - 2.0 * m);
  vec3 p = mix(a, b, m);

  // In flight the points are lifted by a shared current.
  float flight = sin(m * 3.14159265);
  vec3 q = p * 0.33 + vec3(0.0, uTime * 0.12, 0.0);
  vec3 current = vec3(sin(q.y * 1.7 + q.z), 0.7 + cos(q.x * 1.3 - q.z), sin(q.x * 1.1 + q.y * 1.4));
  p += flight * current * (0.22 + 0.3 * seed);

  vec4 colorA = vec4(mix(aColorA.rgb, tintA.rgb, tintA.a), aColorA.a * litA);
  vec4 colorB = vec4(mix(aColorB.rgb, tintB.rgb, tintB.a), aColorB.a * litB);
  vColor = mix(colorA, colorB, m);
  vColor.a *= 1.0 + 0.7 * flight;

  gl_Position = uView * vec4(p, 1.0);
  float size = mix(fract(aPosA.w), fract(aPosB.w), m) * 0.16 * uPixels / gl_Position.w;
  size = min(size, uMaxSize);
  float drawn = max(size, 1.6);
  vColor.a *= min(1.0, (size * size) / (drawn * drawn));

  // Ignition: the field lights up from the left in the first seconds.
  float spark = clamp(uIgnite * 1.7 - order * 0.7, 0.0, 1.0);
  vColor.a *= spark * (1.0 + 2.5 * (1.0 - spark));
  gl_PointSize = drawn * 1.7;

  vec2 pixel = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uViewport;
  vColor.a *= quiet(pixel, uQuietEdge);
}`;


export const pointFragment = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 color;
${ink}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float glow = exp(-3.6 * r2) * (1.0 - r2);
  color = paint(vColor.rgb * (1.0 + 0.5 * glow), vColor.a * glow * 1.35);
}`;

// ---- lines: instanced quads with a constant feathered edge ------------

export const lineVertex =
  common +
  `
layout(location=0) in vec4 iA;    // xyz, kind
layout(location=1) in vec4 iB;    // xyz, width in hundredths of a unit
layout(location=2) in vec4 iData;
layout(location=3) in vec4 iColor;
layout(location=4) in float iOrder;

uniform vec2 uViewport;
uniform float uReveal;
uniform float uLocalLine;
uniform float uMaxWidth;
out vec4 vColor;
out float vEdge;
out float vHalf;
${front}
${share}

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float litA, litB;
  vec4 tint;
  int kind = int(iA.w);
  vec3 a = pose(kind, iA.xyz, iData, 0.0, uLocalLine, litA, tint);
  vec4 dataB = iData;
  if (kind == PLAYHEAD) dataB.x = 0.0;
  vec3 b = pose(kind, iB.xyz, dataB, 0.0, uLocalLine, litB, tint);

  // Each segment grows out of its start: in the order the scene gives it when
  // the page opens, and behind the front when the scene changes.
  vec4 ca = uView * vec4(a, 1.0);
  float extent = smoothstep(0.0, 1.0, clamp(uReveal * 1.35 - iOrder * 0.35, 0.0, 1.0));
  extent *= grown((ca.x / max(ca.w, 0.1) * 0.5 + 0.5) * uViewport.x);
  b = mix(a, b, extent);

  vec4 cb = uView * vec4(b, 1.0);
  float near = 0.35;
  if (ca.w < near && cb.w < near) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (ca.w < near) ca = mix(ca, cb, (near - ca.w) / (cb.w - ca.w));
  if (cb.w < near) cb = mix(cb, ca, (near - cb.w) / (ca.w - cb.w));

  vec2 sa = ca.xy / ca.w * uViewport * 0.5, sb = cb.xy / cb.w * uViewport * 0.5;
  vec2 along = sb - sa;
  float len = max(length(along), 1e-4);
  along /= len;
  vec4 clip = mix(ca, cb, corner.x);
  float taper = iB.w < 0.0 ? mix(1.0, 0.25, corner.x) : 1.0;
  float width = abs(iB.w) * 0.01 * uPixels / clip.w * taper;
  float drawn = clamp(width, 1.15, uMaxWidth);
  float reach = drawn * 0.5 + 0.8;
  vec2 offset = vec2(-along.y, along.x) * (corner.y * 2.0 - 1.0) * reach
              + along * (corner.x * 2.0 - 1.0) * drawn * 0.25;
  clip.xy += offset / (uViewport * 0.5) * clip.w;
  gl_Position = clip;
  vEdge = (corner.y * 2.0 - 1.0) * reach;
  vHalf = drawn * 0.5;
  vColor = iColor;
  vColor.a *= mix(litA, litB, corner.x) * step(0.001, extent) * clamp(width / drawn, 0.22, 1.0);
}`;

export const lineFragment = `#version 300 es
precision highp float;
in vec4 vColor;
in float vEdge;
in float vHalf;
out vec4 color;
${quiet}
${front}
${share}
${ink}
void main() {
  float a = 1.0 - smoothstep(vHalf - 0.4, vHalf + 0.8, abs(vEdge));
  color = paint(vColor.rgb, vColor.a * a * share(gl_FragCoord.x) * quiet(gl_FragCoord.xy, uQuietEdge));
}`;

// ---- surfaces: dark faces that hide what lies behind them --------------

export const faceVertex =
  common +
  `
layout(location=0) in vec4 aPos;  // xyz, kind
layout(location=1) in vec4 aData;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aRest; // height it grows from, glow share

uniform vec2 uViewport;
uniform float uLocalLine;
out vec4 vColor;
out float vGlow;
out float vWater;
out float vQuiet;                 // bright faces dim behind text, dark ones need not
${front}
${share}

void main() {
  float lit;
  vec4 tint;
  vec3 p = pose(int(aPos.w), aPos.xyz, aData, 0.0, uLocalLine, lit, tint);
  bool signal = int(aPos.w) == SCOPE || int(aPos.w) == PHASE; // these follow their lines at once
  gl_Position = uView * vec4(p, 1.0);
  if (!signal) {
    p.y = mix(aRest.x, p.y, grown((gl_Position.x / max(gl_Position.w, 0.1) * 0.5 + 0.5) * uViewport.x));
    gl_Position = uView * vec4(p, 1.0);
  }
  vColor = vec4(aColor.rgb, aColor.a * (int(aPos.w) == ZONE ? lit : mix(1.0, lit, aRest.y)));
  vGlow = aRest.y;
  vWater = int(aPos.w) == WAVE ? 1.0 : 0.0;
  float brightness = dot(aColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vQuiet = int(aPos.w) == ZONE ? 1.0 : max(aRest.y, smoothstep(0.08, 0.25, brightness));
}`;

export const faceFragment = `#version 300 es
precision highp float;
in vec4 vColor;
in float vGlow;
in float vWater;
in float vQuiet;
uniform float uClearText;         // 1 where text scrolls right over the picture
out vec4 color;
${quiet}
${front}
${share}
${ink}
const vec3 WATER = vec3(0.76, 0.85, 0.90); // the sea by day
const float GRAIN = 2.0;          // pixels

void main() {
  // Faces fall apart in grains, so what stands behind them shows through.
  vec2 grain = floor(gl_FragCoord.xy / GRAIN);
  if (share(gl_FragCoord.x) < 0.02 + 0.96 * fract(sin(dot(grain, vec2(12.9898, 78.233))) * 43758.5453)) discard;
  float day = daylight();
  float dim = quiet(gl_FragCoord.xy, uQuietEdge);
  // The sea stays under everything. Other faces dissolve into the sky at
  // sunrise, and make way for text that scrolls right over them.
  float alpha = vColor.a * mix(mix(1.0, dim, uClearText) * (1.0 - day), 1.0, vWater);
  vec3 rgb = mix(vColor.rgb * mix(1.0, dim, vQuiet * (1.0 - uClearText)), WATER, day * vWater);
  // Glowing faces add light, solid faces cover the picture behind them.
  color = vec4(rgb * alpha, alpha * (1.0 - vGlow));
}`;

// ---- glow: one wide light per scene, with noise against banding --------

// One triangle that covers the window.
export const screenVertex = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(p, 0.999, 1.0);
}`;

export const glowFragment = `#version 300 es
precision highp float;
uniform vec4 uGlow;               // centre and radii in pixels
uniform vec4 uGlowColor;
out vec4 color;
${quiet}
${ink}
const vec3 HAZE = vec3(1.0, 0.90, 0.70); // sunlight by day
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float r = length((gl_FragCoord.xy - uGlow.xy) / uGlow.zw);
  float g = exp(-2.2 * r * r) * 0.6 + exp(-9.0 * r * r) * 0.5;
  float a = uGlowColor.a * g * mix(0.45, 1.0, quiet(gl_FragCoord.xy, 3.0 * uQuietEdge));
  float day = daylight();
  color = vec4(mix(uGlowColor.rgb, HAZE, day) * a, a * day);
  color.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.001, g);
}`;

// ---- film: the finished picture, with coverage to match its light -------

export const filmFragment = `#version 300 es
precision highp float;
uniform sampler2D uFilm;
uniform vec3 uBehind;             // colour of the page behind the picture
out vec4 color;
void main() {
  vec4 film = texelFetch(uFilm, ivec2(gl_FragCoord.xy), 0);
  float cover = max(film.a, max(film.r, max(film.g, film.b)));
  // What the extra coverage hides of the page comes back as colour.
  color = vec4(min(film.rgb + uBehind * (cover - film.a), cover), cover);
}`;
