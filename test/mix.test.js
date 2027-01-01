import { test } from 'node:test';
import assert from 'node:assert/strict';
import { echoSend } from '../src/mix.js';

test('the live take is dry and older takes get wetter, darker and longer', () => {
  assert.equal(echoSend(0).wet, 0);
  for (let age = 1; age < 4; age++) {
    const a = echoSend(age);
    const b = echoSend(age + 1);
    assert.ok(b.wet >= a.wet && b.lp <= a.lp && b.time >= a.time, `age ${age}`);
  }
  for (let age = 0; age < 6; age++) {
    const s = echoSend(age);
    assert.ok(s.feedback < 0.5 && s.time < 1 && s.wet <= 0.4, `age ${age} out of range`);
  }
});
