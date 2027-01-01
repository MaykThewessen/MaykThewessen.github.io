// Draws yesterday, today and tomorrow next to each other on one scale. The
// markup of a day is the template in index.html, this only fills it in.

import { QUARTER, QUARTERS_PER_DAY, indexAt, loadSeries, scaleFor, splitDays, timeOf } from './prices.js';

const HOURS_BETWEEN_LABELS = 6;
const dateText = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const withMinus = (text) => text.replace('-', '\u2212');
const cents = (price) => Math.round(price * 100) / 100 || 0; // never minus zero
const money = (price) => (price === null ? 'no price' : withMinus(cents(price).toFixed(2)));

function make(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

const spanOf = (day, i) => {
  const { start } = day.quarters[i];
  return `${timeOf(start, day)} to ${timeOf(start + QUARTER, day)}`;
};

// ---- one day -------------------------------------------------------------

class DayView {
  constructor(template) {
    this.root = template.content.firstElementChild.cloneNode(true);
    this.parts = Object.fromEntries([...this.root.querySelectorAll('[data-part]')].map((element) => [element.dataset.part, element]));
    this.listen();
  }

  listen() {
    const { plot, slider } = this.parts;
    const follow = (event) => this.select(this.indexUnder(event));
    plot.addEventListener('pointerdown', follow);
    plot.addEventListener('pointermove', follow);
    // A tapped price stays until the next tap.
    plot.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') this.clear(); });
    document.addEventListener('pointerdown', (event) => { if (!plot.contains(event.target)) this.clear(); });
    slider.addEventListener('focus', () => this.select(slider.valueAsNumber));
    slider.addEventListener('input', () => this.select(slider.valueAsNumber));
    slider.addEventListener('blur', () => this.clear());
    slider.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.clear(); });
  }

  indexUnder({ clientX }) {
    const { left, width } = this.parts.plot.getBoundingClientRect();
    const count = this.day.quarters.length;
    return Math.max(0, Math.min(count - 1, Math.floor(((clientX - left) / width) * count)));
  }

  fill(day, scale, now) {
    this.day = day;
    this.yOf = (price) => ((scale.top - price) / (scale.top - scale.bottom)) * 100;
    const { name, date, plot, empty, stats } = this.parts;
    name.textContent = day.name;
    date.textContent = dateText.format(Date.parse(day.date));
    plot.hidden = stats.hidden = !day.summary;
    empty.hidden = Boolean(day.summary);
    empty.textContent = day.name === 'Tomorrow'
      ? 'Not published yet. The prices for tomorrow come out around 13:00.'
      : 'The source has no prices for this day.';
    this.fillNote();
    if (!day.summary) return;
    this.fillAxes(scale);
    this.fillCurve();
    this.fillStats();
    this.fillNow(now);
  }

  fillNote() {
    const { quarters, summary } = this.day;
    const notes = [];
    if (quarters.length !== QUARTERS_PER_DAY) notes.push(`The clock changes, so this day has ${quarters.length} quarter-hours.`);
    if (summary?.missing) notes.push(`${summary.missing} of ${quarters.length} quarter-hours have no price.`);
    this.parts.note.textContent = notes.join(' ');
  }

  fillAxes({ ticks }) {
    const { quarters } = this.day;
    this.parts.ticks.replaceChildren(...ticks.map((tick) => {
      const line = make('span', withMinus(String(tick)), tick === 0 ? 'zero' : '');
      line.style.top = `${this.yOf(tick)}%`;
      return line;
    }));
    const labelled = quarters.map(({ start }, i) => [timeOf(start, this.day).slice(0, 5), i])
      .filter(([time]) => time.endsWith(':00') && Number(time.slice(0, 2)) % HOURS_BETWEEN_LABELS === 0);
    this.parts.hours.replaceChildren(...labelled.map(([time, i]) => {
      const label = make('span', time);
      label.style.left = `${(i / quarters.length) * 100}%`;
      return label;
    }));
  }

  fillCurve() {
    const { quarters } = this.day;
    const zero = this.yOf(0);
    let line = '';
    let area = '';
    quarters.forEach(({ price }, i) => {
      if (price === null) return;
      const y = this.yOf(price).toFixed(2);
      const joined = i > 0 && quarters[i - 1].price !== null;
      line += `${joined ? 'V' : `M${i} `}${y}H${i + 1}`;
      area += `M${i} ${zero}V${y}H${i + 1}V${zero}Z`;
    });
    this.parts.curve.setAttribute('viewBox', `0 0 ${quarters.length} 100`);
    this.parts.line.setAttribute('d', line);
    this.parts.area.setAttribute('d', area);
  }

  fillStats() {
    const { average, lowest, highest } = this.day.summary;
    const { quarters } = this.day;
    this.parts.average.textContent = money(average);
    for (const [name, quarter] of Object.entries({ lowest, highest })) {
      this.parts[name].textContent = money(quarter.price);
      this.parts[`${name}Time`].textContent = `at ${timeOf(quarter.start, this.day)}`;
      this.place(this.parts[`${name}Dot`], quarters.indexOf(quarter));
    }
  }

  fillNow(now) {
    const { nowLine, slider } = this.parts;
    const current = indexAt(this.day, now);
    nowLine.hidden = current < 0;
    if (current >= 0) this.place(nowLine, current);
    slider.max = this.day.quarters.length - 1;
    slider.setAttribute('aria-label', `Price per quarter-hour, ${this.day.name.toLowerCase()}`);
    if (this.selected !== undefined) this.select(Math.min(this.selected, slider.max));
    else this.setSlider(Math.max(0, current));
  }

  // Puts a mark on the middle of a quarter-hour, at the height of its price.
  place(element, i) {
    const { price } = this.day.quarters[i];
    element.style.setProperty('--x', `${((i + 0.5) / this.day.quarters.length) * 100}%`);
    element.style.setProperty('--y', `${this.yOf(price ?? 0)}%`);
    element.classList.toggle('no-price', price === null);
  }

  setSlider(i) {
    const { slider } = this.parts;
    slider.value = i;
    const { price } = this.day.quarters[i];
    slider.setAttribute('aria-valuetext', `${spanOf(this.day, i)}, ${money(price)}${price === null ? '' : ' EUR/MWh'}`);
  }

  select(i) {
    const { cross, crossPrice, crossTime } = this.parts;
    this.selected = i;
    this.setSlider(i);
    this.place(cross, i);
    cross.classList.toggle('before', i > this.day.quarters.length / 2);
    crossPrice.textContent = money(this.day.quarters[i].price);
    crossTime.textContent = spanOf(this.day, i);
    cross.hidden = false;
  }

  clear() {
    this.selected = undefined;
    this.parts.cross.hidden = true;
  }
}

// ---- table ---------------------------------------------------------------

function tableOf(day) {
  const table = make('table');
  const head = table.createTHead().insertRow();
  for (const text of ['Hour', ':00', ':15', ':30', ':45']) head.append(Object.assign(make('th', text), { scope: 'col' }));
  const body = table.createTBody();
  day.quarters.forEach(({ start, price }, i) => {
    if (i % 4 === 0) body.insertRow().append(Object.assign(make('th', timeOf(start, day)), { scope: 'row' }));
    body.lastElementChild.append(make('td', money(price)));
  });
  table.prepend(make('caption', `${day.name}, EUR/MWh`));
  return table;
}

// ---- the section ---------------------------------------------------------

function fillCurrent(section, today, now) {
  const i = indexAt(today, now);
  const { price } = today.quarters[i];
  section.querySelector('[data-current="price"]').textContent = money(price);
  section.querySelector('[data-current="unit"]').hidden = price === null;
  section.querySelector('[data-current="time"]').textContent = `now, ${spanOf(today, i)}`;
}

function fillSection(section, views, series, now) {
  const days = splitDays(series, now);
  const scale = scaleFor(days);
  const zero = scale.top / (scale.top - scale.bottom);
  for (const stop of section.querySelectorAll('#price-ink stop')) stop.setAttribute('offset', zero);
  views.forEach((view, i) => view.fill(days[i], scale, now));
  fillCurrent(section, days[1], now);
  section.querySelector('.price-tables').replaceChildren(...days.filter(({ summary }) => summary).map(tableOf));
}

// Moves along with the clock, and asks again until all three days are complete.
export function startDayAhead(section, showState) {
  const views = Array.from({ length: 3 }, () => new DayView(section.querySelector('template')));
  section.querySelector('.price-days').append(...views.map(({ root }) => root));
  let series = null;
  let timer;

  async function refresh() {
    if (document.hidden) return;
    const complete = series && splitDays(series, Date.now()).every(({ summary }) => summary?.missing === 0);
    if (!complete) series = await loadSeries(Date.now()).catch(() => series);
    if (series) fillSection(section, views, series, Date.now());
    showState(series ? 'ready' : 'failed');
    clearTimeout(timer);
    timer = setTimeout(refresh, QUARTER - (Date.now() % QUARTER));
  }

  document.addEventListener('visibilitychange', refresh);
  return refresh();
}
