// The Dutch day-ahead price per quarter-hour: loading it, and cutting it into
// days on the clock of Amsterdam. Nothing in here touches the page.

// SMARD files the Netherlands as filter 256, under the region DE.
const SOURCE = 'https://www.smard.de/app/chart_data/256/DE/';
const LOAD_WITHIN = 15000; // ms
export const QUARTER = 15 * 60 * 1000;
const HOUR = 4 * QUARTER;
const DAY = 24 * HOUR;
export const QUARTERS_PER_DAY = DAY / QUARTER;

// ---- time ----------------------------------------------------------------

const clock = (locale, options) => new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Amsterdam', ...options });
const isoDate = clock('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });
const hourMinute = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const plainTime = clock('en-GB', hourMinute);
const zonedTime = clock('en-GB', { ...hourMinute, timeZoneName: 'short' });

export const dateIn = (ms) => isoDate.format(ms);
const shiftDate = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

// At midnight UTC the hour on the Dutch clock is its lead over UTC. The clock
// changes at 01:00 UTC, so that lead still holds for the midnight just before.
function midnight(date) {
  const utc = Date.parse(date);
  return utc - Number(plainTime.format(utc).slice(0, 2)) * HOUR;
}

// In October the hour from 02:00 comes twice, so that day names the time zone.
export const timeOf = (ms, { quarters }) => (quarters.length > QUARTERS_PER_DAY ? zonedTime : plainTime).format(ms);

// ---- days ----------------------------------------------------------------

function dayOf(name, date, priceAt) {
  const [from, to] = [midnight(date), midnight(shiftDate(date, 1))];
  const quarters = Array.from({ length: (to - from) / QUARTER }, (_, i) => {
    const start = from + i * QUARTER;
    const price = priceAt.get(start);
    return { start, price: Number.isFinite(price) ? price : null };
  });
  return { name, date, quarters, summary: summarise(quarters) };
}

export function splitDays(series, now) {
  const priceAt = new Map(series);
  const today = dateIn(now);
  return ['Yesterday', 'Today', 'Tomorrow'].map((name, i) => dayOf(name, shiftDate(today, i - 1), priceAt));
}

// Null as long as a day has no prices at all.
export function summarise(quarters) {
  const known = quarters.filter(({ price }) => price !== null);
  if (known.length === 0) return null;
  const pick = (better) => known.reduce((best, quarter) => (better(quarter.price, best.price) ? quarter : best));
  return {
    average: known.reduce((sum, { price }) => sum + price, 0) / known.length,
    lowest: pick((a, b) => a < b),
    highest: pick((a, b) => a > b),
    missing: quarters.length - known.length,
  };
}

export const indexAt = ({ quarters }, now) => quarters.findIndex(({ start }) => start <= now && now < start + QUARTER);

// ---- scale ---------------------------------------------------------------

const TICK_GAPS = 4;
const SMALLEST_SPAN = 10; // EUR/MWh, so that a flat day still has an axis

// One round scale for all days. Zero is always on it.
export function scaleFor(days) {
  const prices = days.flatMap(({ quarters }) => quarters.map(({ price }) => price ?? 0));
  const [low, high] = [Math.min(0, ...prices), Math.max(0, ...prices)];
  const rough = Math.max(SMALLEST_SPAN, high - low) / TICK_GAPS;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * magnitude).find((size) => size >= rough);
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  return { bottom: first * step, top: last * step, ticks: Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step) };
}

// ---- loading -------------------------------------------------------------

// Asks SMARD whether a stored copy is still the latest: tomorrow arrives in
// a file that already exists.
async function loadJson(name) {
  const response = await fetch(SOURCE + name, { cache: 'no-cache', signal: AbortSignal.timeout(LOAD_WITHIN) });
  if (!response.ok) throw new Error(`SMARD answered ${response.status}`);
  return response.json();
}

// SMARD keeps one file per week, named after its first moment.
export const weeksFor = (starts, from, to) => starts.filter((start, i) => start < to && (starts[i + 1] ?? Infinity) > from);

export async function loadSeries(now) {
  const today = dateIn(now);
  const { timestamps } = await loadJson('index_quarterhour.json');
  const weeks = weeksFor(timestamps, midnight(shiftDate(today, -1)), midnight(shiftDate(today, 2)));
  const files = await Promise.all(weeks.map((week) => loadJson(`256_DE_quarterhour_${week}.json`)));
  return files.flatMap(({ series }) => series);
}
