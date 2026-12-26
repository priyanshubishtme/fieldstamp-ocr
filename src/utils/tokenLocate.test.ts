import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractValues, locateValue } from './tokenLocate'

test('ACC: 5.089 m isolates the value', () => {
  const words = ['ACC:', '5.089', 'm'].map((text, i) => ({ text, box: { x: i / 10, y: 0.8, width: 0.08, height: 0.03 } }))
  assert.deepEqual(locateValue(words, 'accuracy', '5.089'), words[1].box)
  assert.equal(extractValues('ACC: 5.089 m').accuracy, '5.089')
  assert.equal(locateValue(words, 'accuracy', '5.08'), undefined)
})

test('signed coordinates and elevation retain their minus signs', () => {
  assert.deepEqual(extractValues('Lat: -12.250°\nLong: -4.5°\nElev: -3 m'), {
    latitude: '-12.250', longitude: '-4.5', elevation: '-3',
  })
})
