import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces } from '../cash.js';

test('an amount becomes the notes and coins you would pay with', () => {
  assert.deepEqual(pieces(3750), [2000, 1000, 500, 200, 50]);
  assert.deepEqual(pieces(99), [50, 20, 20, 5, 2, 2]);
  assert.deepEqual(pieces(0), []);
});

test('the pieces always add up to the amount', () => {
  for (const cents of [1, 499, 500, 1250, 38888, 123456])
    assert.equal(pieces(cents).reduce((a, b) => a + b, 0), cents);
});
