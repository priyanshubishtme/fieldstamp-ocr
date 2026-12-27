import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { flagsReport } from './flagsReport'
import { defaults, prepare } from './edit'
import { parseSheet } from './xlsxParse'

test('report includes three sheets with before and after columns', () => {
  const book = XLSX.read(flagsReport([]))
  assert.deepEqual(book.SheetNames, ['Flags Report', 'Double Watermarks', 'All Processed'])
  assert.equal(book.Sheets['Flags Report'].J1.v, 'Before Date')
  assert.equal(book.Sheets['Flags Report'].K1.v, 'After Date')
})

test('populated report reflects edits, blanks, duplicate removal, skips and phone pass-through', () => {
  const original = Uint8Array.of(255,216,255,217)
  const rows = parseSheet(new TextEncoder().encode('record_id,filename,acc,keep_original\n1,a.jpg,6.0000,\n2,phone.jpg,6,yes\n3,kept.jpg,5.089,'))
  const box = { x: 0, y: 0.7, width: 0.1, height: 0.04 }
  const cluster = { side: 'left' as const, box, exact: false, rawText: '', values: { accuracy: '5.089' },
    words: [{ text: '5.089', box }] }
  const records = rows.map((correction, i) => {
    const input = { path: 'Survey/' + correction.filename, original, correction, engine: 'Local OCR',
      clusters: i ? [cluster] : [cluster, { ...cluster, side: 'right' as const }] }
    const result = prepare(input, defaults(input))
    return i ? result : { ...result, output: original.slice(), updatedTags: ['GPSHPositioningError'], duplicateAction: result.settings.rule }
  })
  const book = XLSX.read(flagsReport(records))
  const read = (name: string) => XLSX.utils.sheet_to_json<Record<string, string | number>>(book.Sheets[name])
  const [edited, phone, kept] = read('All Processed')
  assert.equal(edited['After ACC'], '6.0000')
  assert.match(String(edited['Fields Unchanged/Skipped']), /elevation \(missing-in-excel\)/)
  assert.equal(edited['EXIF Fields Updated'], 'GPSHPositioningError')
  assert.equal(edited['Double WM Action'], 'Remove Left, Keep Right')
  assert.equal(edited['Updated Field Count'], 1)
  assert.equal(phone['Phone Storage'], 'Yes')
  assert.equal(phone['After ACC'], '5.089')
  assert.equal(kept['Updated Field Count'], 0)
  assert.equal(read('Flags Report').length, 2)
  assert.equal(read('Double Watermarks').length, 1)
})
