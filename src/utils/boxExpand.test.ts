import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandToCard } from './boxExpand'

test('padding stops at the split and bottom', () => {
  const box = expandToCard([{ text: 'ABC', box: { x: 0.4, y: 0.96, width: 0.1, height: 0.04 } }], 'left')
  assert.equal(box.x + box.width, 0.5)
  assert.equal(box.y + box.height, 1)
})

test('a dark card in the original right crop grows to all four edges', () => {
  const width = 101, height = 54
  const data = new Uint8ClampedArray(width * height * 4).fill(175)
  for (let y = 6; y < 48; y++) for (let x = 8; x < 94; x++) {
    const offset = (y * width + x) * 4
    data.fill(62 + (x + y) % 19, offset, offset + 3)
  }
  const words = [{ text: 'ACC:', box: { x: 124 / 201, y: 85 / 120, width: 45 / 201, height: 10 / 120 } }]
  const origin = { x: 100, y: 66, fullWidth: 201, fullHeight: 120 }
  const box = expandToCard(words, 'right', { data, width, height }, origin)
  assert.ok(box.x * 201 <= 108 && (box.x + box.width) * 201 >= 194)
  assert.ok(box.y * 120 <= 72 && (box.y + box.height) * 120 >= 114)
  assert.ok(box.width < 0.46 && box.height < 0.4)
  for (let y = 6; y < height; y++) for (let x = 8; x < 94; x++) {
    const offset = (y * width + x) * 4
    data.fill(70, offset, offset + 3)
  }
  const clipped = expandToCard([{ ...words[0], box: { ...words[0].box, y: 92 / 120 } }],
    'right', { data, width, height }, origin)
  assert.equal(clipped.y + clipped.height, 1)
  for (const level of [43, 180]) {
    data.fill(level)
    for (let y = 20; y < 27; y++) for (let x = 27; x < 66; x += 5) {
      const offset = (y * width + x) * 4
      data.fill(240, offset, offset + 3)
    }
    assert.deepEqual(expandToCard(words, 'right', { data, width, height }, origin), expandToCard(words, 'right'))
  }
})
