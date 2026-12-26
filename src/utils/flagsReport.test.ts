import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { flagsReport } from './flagsReport'

test('report includes three sheets with before and after columns', () => {
  const book = XLSX.read(flagsReport([]))
  assert.deepEqual(book.SheetNames, ['Flags Report', 'Double Watermarks', 'All Processed'])
  assert.equal(book.Sheets['Flags Report'].J1.v, 'Before Date')
  assert.equal(book.Sheets['Flags Report'].K1.v, 'After Date')
})
