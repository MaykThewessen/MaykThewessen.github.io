// Loaded in the head of every page with a moving picture, before the first
// paint. It chooses between the moving picture and the stills, and it is the
// one way back to the stills. Without this file a page simply shows stills.

(function () {
  const START_WITHIN = 8000; // ms, after that the reader gets the stills
  const root = document.documentElement;
  const lessData = navigator.connection && navigator.connection.saveData;
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!window.WebGL2RenderingContext || lessMotion || lessData) return;
  root.classList.add('moving');

  // The page with stills is shorter, so hold on to the line being read.
  window.showStills = function () {
    clearTimeout(window.stillsTimer);
    if (!root.classList.contains('moving')) return;
    const line = [...document.querySelectorAll('main :is(h1, h2, h3, h4, p, li, dd)')]
      .find((element) => element.getBoundingClientRect().bottom > 0 && element.offsetHeight > 0);
    const before = line && line.getBoundingClientRect().top;
    root.classList.remove('moving', 'drawn');
    if (line && window.scrollY > 0) window.scrollBy({ top: line.getBoundingClientRect().top - before, behavior: 'instant' });
  };
  window.stillsTimer = setTimeout(window.showStills, START_WITHIN);
})();
