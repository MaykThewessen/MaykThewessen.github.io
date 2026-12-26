// Homepage behaviour: start the moving picture, drive the pipeline rail and
// the battery readout, load the real prices, and filter the toolbox. The page
// works without it.

import { startFlow } from './flow/start.js';

// ---- moving picture ------------------------------------------------------

const readout = document.querySelector('.readout');
const fields = Object.fromEntries(
  [...document.querySelectorAll('[data-readout]')].map((element) => [element.dataset.readout, element]),
);

function showReadout({ hour, power, charge }) {
  const minutes = Math.min(23 * 60 + 45, Math.floor((hour * 60) / 15) * 15);
  const pad = (n) => String(n).padStart(2, '0');
  fields.time.textContent = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  fields.action.textContent = power > 0 ? 'Charging' : power < 0 ? 'Discharging' : 'Waiting';
  fields.charge.textContent = `${Math.round(charge * 100)}% full`;
  readout.dataset.power = power;
}

const rail = document.querySelector('.rail');
const railLinks = [...rail.querySelectorAll('a')].map((link) => ({ link, scenes: link.dataset.for.split(' ') }));
let currentScene = null;

function showScene(name, { mix }) {
  // Out of the way while text scrolls past it.
  rail.classList.toggle('moving-on', mix > 0 && mix < 1);
  if (name === currentScene) return;
  currentScene = name;
  const active = railLinks.findIndex(({ scenes }) => scenes.includes(name));
  rail.classList.toggle('shown', active > 0); // the first screen stays clean
  railLinks.forEach(({ link }, i) => {
    link.classList.toggle('passed', i <= active);
    if (i === active) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  });
}

// Its light text needs the night behind it.
new IntersectionObserver(([dawn]) => rail.classList.toggle('daybreak', dawn.isIntersecting || dawn.boundingClientRect.top < 0))
  .observe(document.querySelector('[data-dawn]'));

startFlow(() => import('./flow/scenes/index.js'), {
  onReadout: showReadout,
  onScene: showScene,
  onStart: () => { readout.hidden = false; },
  onStop: () => {
    readout.hidden = true;
    rail.classList.remove('shown');
  },
});

// ---- real day-ahead prices -----------------------------------------------

const dayAhead = document.querySelector('.day-ahead');
const LOAD_AHEAD = '800px'; // before the section scrolls into view
const PRICE_STATES = {
  loading: 'Loading the prices.',
  ready: '',
  failed: 'The prices could not be loaded right now. The source below has them too.',
};

function showPriceState(state) {
  dayAhead.dataset.state = state;
  dayAhead.querySelector('[role="status"]').textContent = PRICE_STATES[state];
}

showPriceState('loading');
new IntersectionObserver(([{ isIntersecting }], observer) => {
  if (!isIntersecting) return;
  observer.disconnect();
  import('./dayahead/chart.js')
    .then(({ startDayAhead }) => startDayAhead(dayAhead, showPriceState))
    .catch(() => showPriceState('failed'));
}, { rootMargin: LOAD_AHEAD }).observe(dayAhead);

// ---- toolbox filter ------------------------------------------------------

const filter = document.querySelector('.tool-filter');
const lower = (element) => element.textContent.toLowerCase();
const topics = [...document.querySelectorAll('.topic')].map((element) => ({
  element,
  title: lower(element.querySelector('h3')),
  introduction: `${lower(element.querySelector('.topic-terms'))} ${lower(element.querySelector('.topic-body > p'))}`,
  tools: [...element.querySelectorAll('.tool')].map((tool) => ({
    tool,
    title: lower(tool.querySelector('h4')),
    entries: [...tool.querySelectorAll('li')].map((item) => ({ item, text: lower(item) })),
  })),
}));

// Shows the blocks with a matching entry or title. A topic whose own title
// matches shows everything, and so does one that only matches in its text.
function filterTopic({ element, title, introduction, tools }, query) {
  const found = tools.map((block) => {
    const hits = block.entries.filter(({ text }) => query !== '' && text.includes(query));
    block.entries.forEach((entry) => entry.item.classList.toggle('hit', hits.includes(entry)));
    return title.includes(query) || block.title.includes(query) ? block.entries.length : hits.length;
  });
  const whole = found.every((count) => count === 0) && introduction.includes(query);
  let shown = 0;
  tools.forEach(({ tool, entries }, i) => {
    const count = whole ? entries.length : found[i];
    tool.hidden = count === 0;
    shown += count;
  });
  element.hidden = shown === 0;
  element.open = query !== '' && shown > 0;
  return shown;
}

function applyFilter() {
  const query = filter.querySelector('input').value.trim().toLowerCase();
  const counts = topics.map((topic) => filterTopic(topic, query)).filter((count) => count > 0);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  filter.querySelector('output').textContent =
    query === '' ? '' : total === 0 ? 'Nothing found' : `${plural(total, 'entry', 'entries')} in ${plural(counts.length, 'topic', 'topics')}`;
}

filter.hidden = false;
filter.addEventListener('input', applyFilter);
filter.addEventListener('submit', (event) => event.preventDefault());
