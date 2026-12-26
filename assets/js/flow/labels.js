// Words that belong to the picture. They are real HTML, placed by the camera.

import { clamp, project, smooth } from './math.js';

const MARGIN = 8; // keeps words inside the window
const CLEARANCE = 36; // distance to the text of the page at which a word is fully visible
const LINE = 24;

// How far a word at this place stays clear of every text block, from 0 to 1.
function clearance(left, top, width, boxes) {
  let nearest = CLEARANCE;
  for (const box of boxes) {
    const dx = Math.max(box.left - left - width, left - box.right, 0);
    const dy = Math.max(box.top - top - LINE, top - box.bottom, 0);
    nearest = Math.min(nearest, Math.hypot(dx, dy));
  }
  return nearest / CLEARANCE;
}

export class Labels {
  constructor(parent) {
    this.layer = document.createElement('div');
    this.layer.className = 'flow-labels';
    this.layer.setAttribute('aria-hidden', 'true');
    parent.append(this.layer);
    this.items = new Map();
  }

  itemsOf(scene) {
    if (!this.items.has(scene)) {
      this.items.set(scene, scene.labels.map((label) => {
        const element = document.createElement('span');
        element.textContent = label.text;
        if (label.small) element.dataset.small = '';
        element.dataset.align = label.align ?? 'centre';
        if (label.color) element.style.color = `rgb(${label.color})`;
        this.layer.append(element);
        const leader = label.points && this.layer.appendChild(document.createElement('i'));
        if (leader) leader.style.color = element.style.color;
        return { ...label, element, leader, shown: -1, width: element.offsetWidth };
      }));
    }
    return this.items.get(scene);
  }

  // `active` lists the scenes on screen with their presence and progress.
  // `boxes` are the text blocks that words have to stay away from.
  // `nightAt` tells how dark the sky is at a height on the screen.
  place(active, matrix, width, height, boxes, nightAt) {
    const visible = new Map(active.map((entry) => [entry.scene, entry]));
    for (const scene of visible.keys()) this.itemsOf(scene);
    for (const [scene, items] of this.items) {
      const state = visible.get(scene);
      for (const item of items) {
        let shown = 0;
        if (state) {
          const { from, to } = item;
          const started = from === 0 ? 1 : smooth(from, from + 0.08, state.local);
          const ended = to === 1 ? 1 : 1 - smooth(to, to + 0.08, state.local);
          shown = clamp(state.presence * 2 - 1) * started * ended;
        }
        if (shown > 0) {
          const [x, y] = project(matrix, item.at);
          const before = item.align === 'right' ? 0 : item.width / 2;
          const px = clamp((x * 0.5 + 0.5) * width - before, MARGIN, width - item.width - MARGIN);
          const py = (0.5 - y * 0.5) * height;
          shown *= clearance(px, py - LINE / 2, item.width, boxes) * nightAt(py);
          item.element.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
          if (item.leader) this.lead(item, matrix, width, height, px + before, py);
        }
        if (Math.abs(shown - item.shown) > 0.004 || (shown === 0 && item.shown !== 0)) {
          item.element.style.opacity = shown.toFixed(3);
          if (item.leader) item.leader.style.opacity = shown.toFixed(3);
          item.shown = shown;
        }
      }
    }
  }

  // A thin line from the word to the place it names.
  lead({ points, leader }, matrix, width, height, x, y) {
    const [nx, ny] = project(matrix, points);
    const [tx, ty] = [(nx * 0.5 + 0.5) * width, (0.5 - ny * 0.5) * height];
    const from = y + (Math.sign(ty - y) * LINE) / 2;
    leader.style.width = `${Math.hypot(tx - x, ty - from).toFixed(1)}px`;
    leader.style.transform = `translate(${x.toFixed(1)}px, ${from.toFixed(1)}px) rotate(${Math.atan2(ty - from, tx - x).toFixed(4)}rad)`;
  }

  remove() {
    this.layer.remove();
  }
}
