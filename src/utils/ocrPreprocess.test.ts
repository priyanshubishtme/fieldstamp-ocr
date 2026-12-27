import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapWordBox, preprocess } from './ocrPreprocess'

test('dark contrast is inverted and enlarged, flat gray stays flat', () => {
  const result = preprocess(Uint8ClampedArray.of(10,10,10,255,80,80,80,255), 2, 1)
  assert.equal(result.width, 4)
  assert.equal(result.data[0], 255)
  assert.equal(result.data[8], 0)
  assert.equal(preprocess(new Uint8ClampedArray(3600).fill(20), 900, 1).inverted, false)
})

test('right and left geometry uses actual crop offsets and scale on odd dimensions', () => {
  const bounds = { x0: 10, x1: 30, y0: 16, y1: 36 }
  assert.deepEqual(mapWordBox(bounds, { x: 50, y: 55 }, 2, 101, 101),
    { x: 55 / 101, y: 63 / 101, width: 10 / 101, height: 10 / 101 })
  assert.deepEqual(mapWordBox(bounds, { x: 0, y: 55 }, 1, 101, 101),
    { x: 10 / 101, y: 71 / 101, width: 20 / 101, height: 20 / 101 })
  const light = preprocess(Uint8ClampedArray.of(90,90,90,255,250,250,250,255), 2, 1)
  assert.equal(light.inverted, false)
  assert.equal(light.data[0], 0)
  assert.equal(light.data[8], 255)
})
