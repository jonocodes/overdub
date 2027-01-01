import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deltaE, simulate, closest } from '../tools/cvd.mjs';

test('CIEDE2000 matches Sharma, Wu and Dalal\'s published pairs', () => {
  assert.equal(deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]).toFixed(4), '2.0425');
  assert.equal(deltaE([50, 2.5, 0], [73, 25, -18]).toFixed(4), '27.1492');
  assert.equal(deltaE([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514]).toFixed(4), '0.9082');
});

test('simulated colour blindness keeps greys grey and merges the pairs each type confuses', () => {
  for (const v of ['protan', 'deutan', 'tritan']) {
    const [r, g, b] = simulate('#808080', v);
    assert.ok(Math.abs(r - g) < 0.01 && Math.abs(g - b) < 0.01, v);
  }
  const de = (a, b) => Object.fromEntries(closest({ a, b }).map((p) => [p.vision, p.de]));
  const redGreen = de('#d04040', '#7f8f30');
  assert.ok(redGreen.deutan < redGreen.normal / 2 && redGreen.protan < redGreen.normal / 2, JSON.stringify(redGreen));
  const blueGreen = de('#3070d0', '#30b090');
  assert.ok(blueGreen.tritan < blueGreen.normal, JSON.stringify(blueGreen));
});
