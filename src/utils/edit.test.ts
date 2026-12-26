import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, renderPhoto } from './edit'
import { parseSheet } from './xlsxParse'
import type { WatermarkCluster } from '../types'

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
