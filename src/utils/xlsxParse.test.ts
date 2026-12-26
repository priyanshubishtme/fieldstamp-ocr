import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { parseSheet } from './xlsxParse'

test('serials, Excel display text, aliases and keep flag', () => {
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([['new_date', 'new_time', 'acc', 'altitude', 'keep_original'], [45292, 0.5, 6, 20, true]])
  sheet.C2.z = '0.0000'
  XLSX.utils.book_append_sheet(book, sheet, 'Data')
  const [row] = parseSheet(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))
  assert.equal(row.values.date, '01-01-2024')
  assert.equal(row.values.time, '12:00:00')
  assert.equal(row.values.accuracy, '6.0000')
  assert.equal(row.keepOriginal, true)
})

test('CSV retains trailing zeroes and AM/PM', () => {
  const [row] = parseSheet(new TextEncoder().encode('filename,new_time,accuracy\na.jpg,3:15 PM,6.0'))
  assert.equal(row.values.accuracy, '6.0')
  assert.equal(row.values.time, '3:15 PM')
})
