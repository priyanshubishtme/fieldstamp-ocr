import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandToCard } from './boxExpand'

test('padding stops at the split and bottom', () => {
  const box = expandToCard([{ text: 'ABC', box: { x: 0.4, y: 0.96, width: 0.1, height: 0.04 } }], 'left')
  assert.equal(box.x + box.width, 0.5)
  assert.equal(box.y + box.height, 1)
})
