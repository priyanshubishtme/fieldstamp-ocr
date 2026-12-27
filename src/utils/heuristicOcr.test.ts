import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heuristicOcr } from './heuristicOcr'

test('detects high contrast rows only in the lower half', () => {
  const data = new Uint8ClampedArray(100 * 100 * 4)
  assert.equal(heuristicOcr(data, 100, 100).length, 0)
  for (let y = 70; y < 80; y++) for (let x = 60; x < 90; x += 4) data.fill(255, (y * 100 + x) * 4, (y * 100 + x) * 4 + 4)
  const full = heuristicOcr(data, 100, 100)
  assert.equal(full[0].side, 'right')
  assert.deepEqual(heuristicOcr(data.subarray(55*100*4), 100, 100, 55),full)
})
