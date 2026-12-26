// Run with: node --test tests/
// The battery in the scene has to behave like a battery.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAYS, STEPS, dayPrices, daySchedule, priceAt, solveDispatch } from '../assets/js/flow/market.js';

const pricesWhere = (sign) => dayPrices.filter((_, i) => Math.sign(daySchedule.power[i]) === sign);

test('state of charge stays within bounds and the day ends empty', () => {
  assert.equal(daySchedule.soc.length, STEPS + 1);
  assert.ok(daySchedule.soc.every((level) => level >= 0 && level <= 1));
  assert.equal(daySchedule.soc[0], 0);
  assert.equal(daySchedule.soc.at(-1), 0);
  assert.equal(Math.max(...daySchedule.soc), 1);
});

test('it charges in the valleys and discharges on the peaks', () => {
  assert.ok(pricesWhere(1).length > 0);
  assert.ok(Math.max(...pricesWhere(1)) < Math.min(...pricesWhere(-1)));
});

test('it stays idle when the spread does not cover the losses', () => {
  const flat = Array.from({ length: STEPS }, (_, i) => 50 + 3 * Math.sin(i / 8));
  assert.ok(solveDispatch(flat).power.every((move) => move === 0));
});

test('the year has a solar dip, an evening peak and negative hours in summer only', () => {
  const summer = 170;
  assert.ok(priceAt(summer, 13) < priceAt(summer, 8));
  assert.ok(priceAt(summer, 13) < priceAt(summer, 19.5));
  const negative = (day) => Array.from({ length: 24 }, (_, hour) => priceAt(day, hour)).some((price) => price < 0);
  const daysBelowZero = Array.from({ length: DAYS }, (_, day) => day).filter(negative);
  assert.ok(daysBelowZero.length > 0);
  assert.ok(daysBelowZero.every((day) => day > 40 && day < 320));
});
