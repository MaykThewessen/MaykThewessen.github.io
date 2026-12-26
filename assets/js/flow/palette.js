// The eight section accents of the site, each one the light of a scene.
export const ACCENT = {
  gold: [224, 180, 73],
  green: [126, 175, 104],
  indigo: [138, 127, 207],
  blue: [94, 149, 204],
  teal: [78, 165, 145],
  amber: [214, 144, 79],
  slate: [126, 154, 166],
  orange: [222, 120, 72],
};

export const LIGHT = {
  sun: [255, 214, 140],
  foam: [178, 212, 236],
  congestion: [255, 52, 44],
  surplus: [92, 226, 214],
  white: [240, 246, 250],
};

export const mixColor = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
