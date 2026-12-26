import { test } from 'node:test'
import assert from 'node:assert/strict'
import { preprocess } from './ocrPreprocess'

test('dark contrast is inverted and enlarged, flat gray stays flat', () => {
  const result = preprocess(Uint8ClampedArray.of(10,10,10,255,80,80,80,255), 2, 1)
  assert.equal(result.width, 4)
  assert.equal(result.data[0], 255)
  assert.equal(result.data[8], 0)
  assert.equal(preprocess(new Uint8ClampedArray(3600).fill(20), 900, 1).inverted, false)
})
