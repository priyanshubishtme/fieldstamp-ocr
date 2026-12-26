import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dedupeExtras } from './dedupeExtras'

test('OCR bullet variants collapse to one line', () => {
  assert.deepEqual(dedupeExtras('Note:\n-- Note:\n· Note:\nACC: 4 m'), ['Note:'])
})
