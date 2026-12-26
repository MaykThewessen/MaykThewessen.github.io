// Stylised market: an invented price for every quarter-hour of a year, and a
// battery schedule solved against one of those days. No market data is used.

import { clamp, gauss, makeRandom } from './math.js';

export const DAYS = 365;
export const STEPS = 96; // quarter-hours in a day
export const HOURS_PER_STEP = 24 / STEPS;

const random = makeRandom(380);
const smoothNoise = (length, passes) => {
  let v = Array.from({ length }, () => random() * 2 - 1);
  for (let p = 0; p < passes; p++) {
    v = v.map((x, i) => (v[(i + length - 1) % length] + 2 * x + v[(i + 1) % length]) / 4);
  }
  const peak = Math.max(...v.map(Math.abs));
  return v.map((x) => x / peak);
};
const wind = smoothNoise(DAYS, 5);
const cloud = smoothNoise(DAYS, 2);

// Shape of the day: morning rise, midday solar dip, evening peak.
export function priceAt(day, hour) {
  const season = (1 - Math.cos((2 * Math.PI * (day - 10)) / DAYS)) / 2; // 0 winter, 1 summer
  const daylight = 3.1 + 2.2 * season;
  const sun = gauss(hour, 13.2, daylight) * (0.22 + 0.95 * season) * (0.82 - 0.3 * cloud[day]);
  const weekend = day % 7 > 4 ? 1 : 0;
  const demand =
    30 * gauss(hour, 8, 1.7) + (58 + 22 * (1 - season)) * gauss(hour, 19.3, 2.1) - 16 * gauss(hour, 3.2, 2.6);
  const base = 78 + 16 * (1 - season) - 30 * wind[day] - 14 * weekend;
  return base + demand * (1 - 0.25 * weekend) - 118 * sun;
}

// Best schedule for a battery that sees the whole day: dynamic programming
// over state of charge. The battery starts and ends the day empty.
export function solveDispatch(prices, { hoursToFill = 2.5, efficiency = 0.88 } = {}) {
  const levels = Math.round(hoursToFill / HOURS_PER_STEP);
  const steps = prices.length;
  let value = Array.from({ length: levels + 1 }, (_, l) => (l === 0 ? 0 : -Infinity));
  const choice = [];
  for (let s = steps - 1; s >= 0; s--) {
    const next = value;
    choice[s] = [];
    value = next.map((_, level) => {
      let best = -Infinity;
      for (const move of [0, 1, -1]) {
        const to = level + move;
        if (to < 0 || to > levels) continue;
        const cash = move > 0 ? -prices[s] / efficiency : move < 0 ? prices[s] : 0;
        if (cash + next[to] > best) {
          best = cash + next[to];
          choice[s][level] = move;
        }
      }
      return best;
    });
  }
  const power = [];
  const soc = [0];
  let level = 0;
  for (let s = 0; s < steps; s++) {
    const move = choice[s][level];
    level += move;
    power.push(move);
    soc.push(level / levels);
  }
  return { power, soc }; // power: 1 charging, -1 discharging; soc has one extra entry
}

const SHOWN_DAY = 142; // a sunny weekday in late spring
export const dayPrices = Array.from({ length: STEPS }, (_, s) => priceAt(SHOWN_DAY, s * HOURS_PER_STEP));
export const daySchedule = solveDispatch(dayPrices);

export function socAt(hour) {
  const s = clamp(hour / HOURS_PER_STEP, 0, STEPS);
  const i = Math.min(STEPS - 1, Math.floor(s));
  const { soc } = daySchedule;
  return soc[i] + (soc[i + 1] - soc[i]) * (s - i);
}

export const powerAt = (hour) =>
  daySchedule.power[Math.min(STEPS - 1, Math.floor(hour / HOURS_PER_STEP))];
