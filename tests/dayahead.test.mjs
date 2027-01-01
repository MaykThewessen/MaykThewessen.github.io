// The real day-ahead prices: cut into Dutch days, whatever the clock does and
// whatever is missing.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { QUARTER, indexAt, loadSeries, scaleFor, splitDays, summarise, timeOf, weeksFor } from '../assets/js/dayahead/prices.js';

const at = (text) => Date.parse(text);
const seriesFrom = (from, to, priceOf) => Array.from({ length: (at(to) - at(from)) / QUARTER }, (_, i) => [at(from) + i * QUARTER, priceOf(i)]);
const quartersWith = (...prices) => prices.map((price, i) => ({ start: i * QUARTER, price }));
const lengths = (now) => splitDays([], at(now)).map(({ quarters }) => quarters.length);

test('three days, each from midnight to midnight in Amsterdam', () => {
  const series = seriesFrom('2026-12-24T23:00Z', '2026-12-27T23:00Z', (i) => Math.floor(i / 96));
  const days = splitDays(series, at('2026-12-26T20:50Z'));
  assert.deepEqual(days.map(({ name, date }) => [name, date]), [['Yesterday', '2026-12-25'], ['Today', '2026-12-26'], ['Tomorrow', '2026-12-27']]);
  days.forEach(({ quarters }, i) => assert.ok(quarters.length === 96 && quarters.every(({ price }) => price === i)));
});

test('just after midnight in Amsterdam the new day is today, also in summer', () => {
  assert.equal(splitDays([], at('2026-12-26T23:00Z'))[1].date, '2026-12-27');
  assert.equal(splitDays([], at('2026-07-01T21:59Z'))[1].date, '2026-07-01');
  assert.equal(splitDays([], at('2026-07-01T22:00Z'))[1].date, '2026-07-02');
});

test('a day with a clock change has 92 or 100 quarter-hours', () => {
  assert.deepEqual(lengths('2026-03-29T10:00Z'), [96, 92, 96]);
  assert.deepEqual(lengths('2026-10-25T10:00Z'), [96, 100, 96]);
  assert.deepEqual(lengths('2026-10-24T10:00Z'), [96, 96, 100]);
});

test('the hour that comes twice is told apart by its time zone', () => {
  const [, spring] = splitDays([], at('2026-03-29T10:00Z'));
  assert.deepEqual([7, 8].map((i) => timeOf(spring.quarters[i].start, spring)), ['01:45', '03:00']);
  const [, autumn] = splitDays([], at('2026-10-25T10:00Z'));
  assert.deepEqual([8, 12].map((i) => timeOf(autumn.quarters[i].start, autumn)), ['02:00 CEST', '02:00 CET']);
});

test('tomorrow has no summary before it is published, as nulls or not at all', () => {
  const known = seriesFrom('2026-12-24T23:00Z', '2026-12-26T23:00Z', () => 50);
  const nulls = seriesFrom('2026-12-26T23:00Z', '2026-12-27T23:00Z', () => null);
  for (const series of [known, [...known, ...nulls]]) {
    const [yesterday, today, tomorrow] = splitDays(series, at('2026-12-26T09:00Z'));
    assert.ok(yesterday.summary && today.summary);
    assert.equal(tomorrow.summary, null);
    assert.equal(tomorrow.quarters.length, 96);
  }
});

test('nulls count as missing, never as zero', () => {
  const { average, lowest, highest, missing } = summarise(quartersWith(null, 40, null, 60));
  assert.deepEqual([average, lowest.price, highest.price, missing], [50, 40, 60, 2]);
});

test('negative and zero prices are ordinary prices, and the first of equals counts', () => {
  const { average, lowest, highest } = summarise(quartersWith(0, -30, -30, 10));
  assert.equal(average, -12.5);
  assert.deepEqual([lowest.price, lowest.start], [-30, QUARTER]);
  assert.equal(highest.price, 10);
});

test('the scale is round, holds every price and always shows zero', () => {
  for (const prices of [[86, 249], [-512, 80], [-20, -5], [0, 0], [null, 3], [3900, 12]]) {
    const { bottom, top, ticks } = scaleFor([{ quarters: quartersWith(...prices) }]);
    assert.ok(ticks.includes(0) && bottom < top, String(prices));
    assert.ok(prices.every((price) => price === null || (price >= bottom && price <= top)), String(prices));
    assert.ok(ticks.length >= 2 && ticks.length <= 7, String(ticks));
  }
});

test('now falls in the quarter-hour that has begun', () => {
  const [, today, tomorrow] = splitDays([], at('2026-12-26T20:59:59Z'));
  assert.equal(timeOf(today.quarters[indexAt(today, at('2026-12-26T20:59:59Z'))].start, today), '21:45');
  assert.equal(indexAt(tomorrow, at('2026-12-26T20:59:59Z')), -1);
});

test('three days can need two week files', () => {
  assert.deepEqual(weeksFor([0, 7, 14, 21], 8, 11), [7]);
  assert.deepEqual(weeksFor([0, 7, 14, 21], 13, 16), [7, 14]);
  assert.deepEqual(weeksFor([0, 7, 14], 19, 22), [14]);
});

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('loading joins the weeks, and one failed file fails the whole', async () => {
  const [first, second] = [at('2026-12-20T23:00Z'), at('2026-12-27T23:00Z')];
  const files = {
    'index_quarterhour.json': { timestamps: [first, second] },
    [`256_DE_quarterhour_${first}.json`]: { series: [[first, 1]] },
    [`256_DE_quarterhour_${second}.json`]: { series: [[second, 2]] },
  };
  globalThis.fetch = async (url) => ({ ok: true, json: async () => files[url.split('/').at(-1)] });
  assert.deepEqual(await loadSeries(at('2026-12-27T12:00Z')), [[first, 1], [second, 2]]);
  globalThis.fetch = async (url) => ({ ok: !url.endsWith(`${second}.json`), status: 503, json: async () => files[url.split('/').at(-1)] });
  await assert.rejects(loadSeries(at('2026-12-27T12:00Z')), /503/);
});

test('invalid prices stay missing and do not spoil the daily figures or the scale', () => {
  const start = at('2026-12-25T23:00Z');
  const series = ['', '0', 0, -20].map((price, i) => [start + i * QUARTER, price]);
  const days = splitDays(series, start);
  const { quarters, summary } = days[1];
  assert.deepEqual(quarters.slice(0, 4).map(({ price }) => price), [null, null, 0, -20]);
  assert.equal(summary.missing, 94);
  assert.equal(summary.average, -10);
  assert.ok(scaleFor(days).ticks.includes(0));
});
