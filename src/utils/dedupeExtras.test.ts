import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dedupeExtras } from './dedupeExtras'

test('OCR bullet variants collapse to one line', () => {
  assert.deepEqual(dedupeExtras('Note:\n-- Note:\n· Note:\nACC: 4 m'), ['Note:'])
})

test('location is retained and the rebuilt Note suppresses its raw line', () => {
  const text = '/ Note: Original\n ·  Site A\n-- Site   A\nNotes about slope'
  assert.deepEqual(dedupeExtras(text, { note: 'Replacement' }), ['Site A', 'Notes about slope'])
  assert.equal(dedupeExtras(text)[0], 'Note: Original')
})
