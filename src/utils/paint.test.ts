import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erase, stampLines } from './paint'

test('duplicate erase blends boundary and leaves outside pixels intact', () => {
  const image = { width: 30, height: 30, data: new Uint8ClampedArray(3600).fill(80) }
  for (let y = 5; y < 25; y++) image.data.fill(10, (y * 30 + 5) * 4, (y * 30 + 25) * 4)
  erase(image, { x: 5, y: 5, width: 20, height: 20 }, true)
  assert.equal(image.data[0], 80)
  assert.equal(image.data[(5 * 30 + 5) * 4], 80)
  assert.ok(Math.abs(image.data[(15 * 30 + 15) * 4] - 80) <= 2)
})

test('full redraw merges measurements and keeps note once', () => {
  assert.deepEqual(stampLines({ note: 'A', accuracy: '6.0000', elevation: '2' }, 'Note: A\nSite 3', ''),
    ['Site 3', 'ACC: 6.0000 m   Elev: 2 m', 'Note: A'])
})
