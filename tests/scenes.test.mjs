// Every scene has to build on both point budgets, without broken numbers.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Faces, Lines, Points } from '../assets/js/flow/geometry.js';
import { makeRandom } from '../assets/js/flow/math.js';
import { SCENES as electronics } from '../assets/js/flow/scenes/electronics.js';
import { SCENES as renewables } from '../assets/js/flow/scenes/field.js';
import { SCENES as home } from '../assets/js/flow/scenes/index.js';
import { REGIONAL } from '../assets/js/flow/scenes/network.js';

const BUDGETS = [365 * 96, 365 * 48];
const finite = (values) => values.every(Number.isFinite);

for (const [name, build] of Object.entries({ ...home, ...electronics, ...renewables })) {
  test(`scene ${name}`, () => {
    for (const budget of BUDGETS) {
      const [points, lines, faces, random] = [new Points(budget), new Lines(), new Faces(), makeRandom(1)];
      const scene = build({ points, lines, faces, random });
      assert.ok(points.length > budget * 0.6, `uses ${points.length} of ${budget} points`);
      points.finish(random, scene.side);
      assert.equal(points.length, budget);
      for (const values of [points.pos, points.data, lines.a, lines.b, lines.data, faces.pos, faces.data]) assert.ok(finite(values));
      for (const local of [0, 0.5, 1]) {
        for (const wide of [true, false]) {
          const { eye, target, half } = scene.view(local, wide);
          assert.ok(finite([...eye, ...target, ...half]));
        }
        assert.ok(finite((scene.glowAt?.(local) ?? scene.glow).at));
      }
    }
  });
}

test('points with the same number stand in the same place in every scene', () => {
  const count = 60 * 60;
  const [points, random] = [new Points(count), makeRandom(3)];
  while (points.left > 0) points.add(0, random(), random(), 0, 1, [0, 0, 0], 1);
  points.finish(random, (pos, data, i) => pos[i]);
  for (let i = 0; i < count; i++) {
    assert.ok(Math.abs(points.pos[i * 4] - Math.floor(i / 60) / 60) < 0.1);
    assert.ok(Math.abs(points.pos[i * 4 + 1] - (i % 60) / 60) < 0.25);
  }
});

test('the regional line from Middenmeer goes to Oostzaan without crossing to Lelystad', () => {
  const links = REGIONAL.map((line) => line.split(' ')).filter((ends) => ends.includes('middenmeer'));
  const neighbours = links.flat();
  assert.ok(neighbours.includes('oostzaan'));
  assert.ok(!neighbours.includes('lelystad'));
});
