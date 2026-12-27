import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, prepare, renderPhoto } from './edit'
import { parseSheet } from './xlsxParse'
import type { WatermarkCluster } from '../types'

test('AI redraw preserves the original if reported text disagrees with structured values', async () => {
  const original = Uint8Array.of(255, 216, 255, 217)
  const correction = parseSheet(new TextEncoder().encode('filename,acc\na.jpg,6.0000'))[0]
  const cluster: WatermarkCluster = {
    side: 'left', exact: false, words: [], rawText: 'ACC: 5.089 m', values: { accuracy: '8.089' },
    box: { x: 0, y: 0.7, width: 0.4, height: 0.3 },
  }
  const input = { path: 'a.jpg', original, clusters: [cluster], correction, engine: 'AI OCR' }
  const record = await renderPhoto(input, { ...defaults(input), method: 'full redraw' })
  assert.equal(record.output, original)
  assert.equal(record.actions.accuracy, 'issue-preserved')
  assert.match(record.error!, /need review/)
  const right: WatermarkCluster = { ...cluster, side: 'right', values: { accuracy: '5.089' } }
  const double = { ...input, clusters: [cluster, right] }
  const protectedPhoto = await renderPhoto(double, { ...defaults(double), method: 'full redraw' })
  assert.equal(protectedPhoto.output, original)
  assert.equal(protectedPhoto.duplicateAction, undefined)
})

test('phone and fully matched photos bypass canvas and preserve bytes', async () => {
  const original = Uint8Array.of(255, 216, 255, 217)
  const correction = parseSheet(new TextEncoder().encode('filename,acc\na.jpg,6.0'))[0]
  const cluster: WatermarkCluster = { side: 'left', exact: false, words: [], rawText: '', values: { accuracy: '6.0' },
    box: { x: 0, y: 0.7, width: 0.4, height: 0.3 } }
  const input = { path: 'a.jpg', original, clusters: [cluster], correction, engine: 'Local OCR' }
  assert.equal((await renderPhoto(input, defaults(input))).output, original)
  const phone = { ...input, path: 'phone.jpg', clusters: [cluster, { ...cluster, side: 'right' as const }] }
  assert.equal((await renderPhoto(phone, defaults(phone))).output, original)
})

test('surgical reconciliation uses local values even if AI supplies conflicting text', () => {
  const original = Uint8Array.of(255, 216, 255, 217)
  const correction = parseSheet(new TextEncoder().encode('filename,acc,elevation\na.jpg,6.0000,543'))[0]
  const box = { x: 0, y: 0.7, width: 0.04, height: 0.03 }
  const clusters: WatermarkCluster[] = [{ side: 'left', exact: false, box, rawText: '',
    values: { accuracy: '9', elevation: '542' }, localValues: { accuracy: '5.089' },
    words: [{ text: '5.089', box }, { text: '542', box: { ...box, x: 0.12 } }],
  }]
  const input = { path: 'a.jpg', original, correction, clusters, engine: 'AI OCR' }
  const result = prepare(input, defaults(input))
  assert.equal(result.before.accuracy, '5.089')
  assert.equal(result.after.accuracy, '6.0000')
  assert.equal(result.actions.elevation, 'issue-preserved')
})
