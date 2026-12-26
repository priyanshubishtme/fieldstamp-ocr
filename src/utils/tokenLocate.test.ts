import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractValues, locateValue } from './tokenLocate'

test('ACC: 5.089 m isolates the value', () => {
  const words = ['ACC:', '5.089', 'm'].map((text, i) => ({ text, box: { x: i / 10, y: 0.8, width: 0.08, height: 0.03 } }))
  assert.deepEqual(locateValue(words, 'accuracy', '5.089'), words[1].box)
  assert.equal(extractValues('ACC: 5.089 m').accuracy, '5.089')
  assert.equal(locateValue(words, 'accuracy', '5.08'), undefined)
})
