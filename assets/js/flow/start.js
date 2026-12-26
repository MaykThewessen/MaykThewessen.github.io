// Starts the moving picture of a page after the first paint, and falls back
// to the stills when WebGL2 fails, the context is lost or the reader wants
// less motion. stills.js has the fallback itself.

const root = document.documentElement;

async function start(load, { onStart, onStop, ...options }) {
  const canvas = document.querySelector('.stage canvas');
  try {
    const create = await load();
    if (!root.classList.contains('moving')) return; // took too long
    clearTimeout(window.stillsTimer);
    const picture = create(canvas, options);
    onStart?.();
    const giveUp = () => {
      picture.stop();
      onStop?.();
      window.showStills();
    };
    canvas.addEventListener('webglcontextlost', giveUp, { once: true });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', giveUp, { once: true });
  } catch (error) {
    console.info('Showing stills instead of the moving picture.', error);
    window.showStills();
  }
}

// load: resolves to a function that builds the picture on a canvas.
export function startPicture(load, options = {}) {
  if (!root.classList.contains('moving')) return;
  // Two frames: the text is on screen before any WebGL work begins.
  requestAnimationFrame(() => requestAnimationFrame(() => start(load, options)));
}

// loadScenes: imports a module that exports SCENES.
export function startFlow(loadScenes, options) {
  startPicture(async () => {
    const [{ Flow }, { SCENES }] = await Promise.all([import('./engine.js'), loadScenes()]);
    return (canvas, callbacks) => new Flow(canvas, SCENES, callbacks);
  }, options);
}
