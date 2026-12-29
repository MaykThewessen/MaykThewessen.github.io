// GLSL for the photographs. A photograph is a flat picture at rest. Between
// two of them it breaks up into points that stand up by their brightness,
// like a relief map, and settle as the next photograph.

export const SHADES = 5; // the navigation and one text per photograph

const common = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uViewport;
uniform sampler2D uPhotoA, uPhotoB;
uniform vec4 uCropA, uCropB;      // scale and offset from the window to the photograph
uniform vec2 uLoaded;             // 1 for a photograph, 0 for none

vec3 photoA(vec2 at) { return texture(uPhotoA, at * uCropA.xy + uCropA.zw).rgb; }
vec3 photoB(vec2 at) { return texture(uPhotoB, at * uCropB.xy + uCropB.zw).rgb; }
float brightness(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// Shade for the text. It falls in from one edge of the photograph and runs
// along that whole edge, so it reads as light and never as a box.
uniform vec4 uShade[${SHADES}];         // direction it falls in, how far in pixels, width of the soft border
uniform float uVeil[${SHADES}];         // 0 for shade under white text, 1 for haze under dark text
uniform float uDepth;                    // dark enough for white text on snow
const vec3 HAZE = vec3(0.80);
vec3 shaded(vec3 rgb, vec2 pixel) {
  for (int i = 0; i < ${SHADES}; i++) {
    float past = dot(pixel, uShade[i].xy) - uShade[i].z;
    float cover = uDepth * (1.0 - smoothstep(0.0, uShade[i].w, past));
    rgb = mix(rgb, HAZE * uVeil[i], cover);
  }
  return rgb;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`;

// ---- the flat photographs ----------------------------------------------

export const flatVertex = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const flatFragment = common + `
uniform float uStayA, uStayB;     // share of each photograph that is still, or already, flat
out vec4 color;

void main() {
  vec2 at = gl_FragCoord.xy / uViewport;
  float grain = noise(at * vec2(uViewport.x / uViewport.y, 1.0) * 5.0) * 0.6 + noise(at * 23.0) * 0.25;
  vec3 a = photoA(at), b = photoB(at);
  // Dark parts let go first, bright parts arrive first.
  float showA = uLoaded.x * smoothstep(0.0, 0.1, uStayA * 1.35 - 0.2 - (grain + 0.15 * (1.0 - brightness(a))) + step(1.0, uStayA));
  float showB = uLoaded.y * smoothstep(0.0, 0.1, uStayB * 1.35 - 0.2 - (grain + 0.15 * (1.0 - brightness(b))) + step(1.0, uStayB));
  vec3 rgb = mix(a, b, step(0.5, uStayB + 0.5 * step(uStayA, 0.0)));
  float alpha = max(showA, showB);
  color = vec4(shaded(rgb, gl_FragCoord.xy) * alpha, alpha);
}`;

// ---- the relief of points ----------------------------------------------

export const reliefVertex = common + `
uniform vec2 uGrid;               // points across and down
uniform float uMix;
uniform float uRelief;            // height of the brightest point
out vec4 vColor;

const float EYE = 2.6;            // distance to a picture that is two units high
const float TILT = 0.95;          // how far the relief leans back, in radians
const float SPREAD = 0.7;         // how far the last point trails the first

void main() {
  vec2 cell = vec2(gl_VertexID % int(uGrid.x), gl_VertexID / int(uGrid.x));
  vec2 at = (cell + 0.5) / uGrid;
  float seed = hash(cell);
  vec3 a = photoA(at), b = photoB(at);

  float order = mix(noise(at * 4.0), seed, 0.35);
  float m = clamp(uMix * (1.0 + SPREAD) - order * SPREAD, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  float flight = sin(m * 3.14159265);
  float lift = sin(uMix * 3.14159265);

  float height = mix(brightness(a), brightness(b), m) * uRelief;
  float aspect = uViewport.x / uViewport.y;
  vec3 p = vec3((at * 2.0 - 1.0) * vec2(aspect, 1.0), height * lift);
  // Bright and dark parts drift apart while the picture changes.
  vec2 current = vec2(noise(at * 6.0 + 3.0), noise(at * 6.0 + 11.0)) - 0.5;
  p.xy += current * flight * (0.25 + 0.5 * seed);
  p.z += flight * seed * 0.35;
  // Without a next photograph the points fall away as dust.
  float gone = 1.0 - uLoaded.y;
  p.y -= gone * m * m * (0.6 + seed);

  float tilt = TILT * lift * (1.0 - 0.5 * gone);
  p.yz = vec2(p.y * cos(tilt) + p.z * sin(tilt), p.z * cos(tilt) - p.y * sin(tilt));
  float w = (EYE - p.z) / EYE;
  gl_Position = vec4(p.x / aspect, p.y, 0.0, w);

  float size = uViewport.y / uGrid.y / w;
  gl_PointSize = size * mix(1.25, 0.95, lift);
  vec3 rgb = mix(a, b, m * uLoaded.y);
  float shade = 1.0 + 0.5 * lift * (height / uRelief - 0.35);
  vec2 pixel = (gl_Position.xy / w * 0.5 + 0.5) * uViewport;
  float alpha = mix(uLoaded.x, uLoaded.y, m);
  // No brighter than white: a soft border would hold more light than coverage,
  // and Chrome drops such pixels on an HDR screen.
  vColor = vec4(min(shaded(rgb * shade, pixel), 1.0), alpha);
}`;

export const reliefFragment = `#version 300 es
precision highp float;
in vec4 vColor;
uniform float uRound;             // squares close the picture at rest, discs in flight
out vec4 color;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float edge = mix(max(abs(c.x), abs(c.y)), length(c), uRound);
  float a = vColor.a * (1.0 - smoothstep(0.8, 1.0, edge) * uRound);
  if (a < 0.01) discard;
  color = vec4(vColor.rgb * a, a);
}`;
