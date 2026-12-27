import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchOCR, aiOCR } from './ocr'
import { parseClusters } from './ocrResponse'
import { fields, type WatermarkCluster } from '../types'

const box = { x: 0.1, y: 0.7, width: 0.3, height: 0.2 }
const local: WatermarkCluster = { side: 'left', box, values: { accuracy: '5.089' }, exact: true, rawText: '',
  words: [{ box, text: '5.089' }] }
const cluster = { ...Object.fromEntries(fields.map(field => [field, ''])), accuracy: '7.0000',
  side: 'left', box_2d: [0.1, 0.1, 0.8, 0.4], locationText: '', rawText: '', backgroundStyle: 'solid', textColor: '#fff' }

test('automatic OCR skips exact results and caps attempts including failed requests', async () => {
  let calls = 0
  let exact = true
  const scan = batchOCR(true, {
    localOCR: async () => [{ ...local, exact }],
    aiOCR: async () => { calls++; throw new Error('offline') },
  })
  const photo = Uint8Array.of(1)
  for (let i = 0; i < 10; i++) await scan(photo)
  assert.equal(calls, 0)
  exact = false
  for (let i = 10; i < 100; i++) await scan(photo)
  assert.equal(calls, 20)
  for (let i = 100; i < 200; i++) await scan(photo)
  assert.equal(calls, 25)
})

test('local-only batches complete without using paid OCR', async () => {
  const scan = batchOCR(false, {
    localOCR: async () => [{ ...local, exact: false }],
    aiOCR: async () => assert.fail('Paid request in local-only mode'),
  })
  for (let i = 0; i < 10; i++) {
    const result = await scan(Uint8Array.of(1))
    assert.equal(result.engine, 'Local OCR')
    assert.equal(result.aiAttempted, false)
  }
})

test('validated AI values preserve distinct local evidence and map the actual crop', async t => {
  const spy = t.mock.method(globalThis, 'fetch', async () => Response.json({ clusters: [cluster], cropTop: 0.54 }))
  const photo = Uint8Array.of(1)
  assert.deepEqual(await aiOCR(photo, [local]), [local])
  assert.equal(spy.mock.callCount(), 0)
  const [result] = await aiOCR(photo, [{ ...local, exact: false }])
  assert.equal(result.localValues?.accuracy, '5.089')
  assert.equal(result.values.accuracy, '7.0000')
  assert.equal(result.box.y, 0.54 + 0.1 * 0.46)
  assert.equal(result.words, local.words)
  assert.equal(result.localBox, local.box)
  assert.throws(() => parseClusters({ clusters: [{ ...cluster, box_2d: ['0', 0, 1, 1] }] }), /Invalid OCR/)
  assert.throws(() => parseClusters({ clusters: [cluster, cluster] }), /Invalid OCR/)
})
