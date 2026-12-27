import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyChanges, changes, reconcile } from './reconcile'

test('blank, normalized match, phone, invalid and unconfident values', () => {
  assert.equal(reconcile({}, { accuracy: ' ' }).accuracy, 'missing-in-excel')
  assert.equal(reconcile({ note: 'A  B' }, { note: ' a b ' }).note, 'matched-unchanged')
  assert.equal(reconcile({}, { accuracy: '5' }, { phone: true }).accuracy, 'issue-preserved')
  assert.equal(reconcile({}, { accuracy: '5' }, { unmatched: true }).accuracy, 'issue-preserved')
  assert.equal(reconcile({}, { latitude: '91' }).latitude, 'issue-preserved')
  assert.equal(reconcile({}, { accuracy: '5' }, { confident: new Set() }).accuracy, 'issue-preserved')
})

test('display precision is significant and survives reconciliation', () => {
  const excel = { accuracy: '6.0000' }
  const actions = reconcile({ accuracy: '6.0' }, excel)
  assert.equal(actions.accuracy, 'update')
  assert.deepEqual(changes(actions, excel), excel)
})

test('matched bytes are returned by reference', () => {
  const original = Uint8Array.of(255, 216, 12, 255, 217)
  const excel = { accuracy: '6.0' }
  const output = applyChanges(original, changes(reconcile(excel, excel), excel), false, () => assert.fail())
  assert.equal(output, original)
  assert.deepEqual(output, Uint8Array.of(255, 216, 12, 255, 217))
})
