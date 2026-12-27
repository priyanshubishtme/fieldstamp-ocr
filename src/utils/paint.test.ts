import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erase, erasePatch, stampLines } from './paint'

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

test('bounded patch erase matches the old full-frame algorithm exactly', () => {
  const width = 400, height = 300
  const source = new Uint8ClampedArray(width * height * 4).map((_, i) => i % 251)
  const actual = source.slice()
  const expected = { width, height, data: source.slice() }
  const box = { x: 345, y: 251, width: 55, height: 49 }
  const context = {
    canvas: { width, height },
    getImageData(x: number, y: number, w: number, h: number) {
      assert.ok(w <= box.width + 2 && h <= box.height + 2)
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h; row++) {
        const start = ((y + row) * width + x) * 4
        data.set(actual.subarray(start, start + w * 4), row * w * 4)
      }
      return { width: w, height: h, data }
    },
    putImageData(patch: ImageData, x: number, y: number, dx: number, dy: number, w: number, h: number) {
      for (let row = dy; row < dy + h; row++) {
        const start = (row * patch.width + dx) * 4
        actual.set(patch.data.subarray(start, start + w * 4), ((y + row) * width + x + dx) * 4)
      }
    },
  }
  erase(expected, box, true)
  erasePatch(context as unknown as CanvasRenderingContext2D, box)
  assert.deepEqual(actual, expected.data)
})
