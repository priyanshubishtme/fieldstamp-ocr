import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestGemini } from './band'
import { batchOCR, aiOCR } from './ocr'
import { parseClusters } from './ocrResponse'
import { fields, type WatermarkCluster } from '../types'

const box = { x: 0.1, y: 0.7, width: 0.3, height: 0.2 }
const local: WatermarkCluster = { side: 'left', box, values: { date:'2025-01-01', time:'10:30:15', latitude:'18.5204', longitude:'73.8567', accuracy:'5.089', elevation:'542.2', note:'North ridge' }, exact: true, rawText: '',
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
  let closed = false
  const original = new Blob(['private source'])
  const band = new Blob(['cropped bytes'], {type:'image/jpeg'})
  const image = {width:201,height:101,close(){closed = true}}
  class Canvas {
    constructor(width: number, height: number) { assert.deepEqual([width,height],[201,46]) }
    getContext() {
      return { drawImage(source: unknown,...args: number[]) {
        assert.equal(source,image)
        assert.deepEqual(args,[0,55,201,46,0,0,201,46])
      } }
    }
    async convertToBlob() { return band }
  }
  const previous = { createImageBitmap: globalThis.createImageBitmap, OffscreenCanvas: globalThis.OffscreenCanvas }
  Object.assign(globalThis, {createImageBitmap:async (photo:Blob) => {assert.equal(photo,original);return image},OffscreenCanvas:Canvas})
  t.after(()=>{Object.assign(globalThis,previous)})
  const spy = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/gemini/ocr')
    assert.equal(init.body,band)
    assert.equal(closed,true)
    assert.equal(new Headers(init.headers).get('X-Photo-Height'),'101')
    return Response.json({clusters:[cluster],cropTop:55/101})
  })
  const photo = Uint8Array.of(1)
  assert.deepEqual(await aiOCR(photo, [local]), [local])
  assert.equal(spy.mock.callCount(), 0)
  const guarded = await requestGemini(original, [local])
  assert.equal(guarded.clusters[0],local)
  assert.equal(spy.mock.callCount(),0)
  const { clusters: [result] } = await requestGemini(original, [{ ...local, exact: false }])
  assert.equal(spy.mock.callCount(),1)
  assert.equal(result.localValues?.accuracy, '5.089')
  assert.equal(result.values.accuracy, '7.0000')
  assert.equal(result.box.y, 55/101 + 0.1 * (1-55/101))
  assert.equal(result.words, local.words)
  assert.equal(result.localBox, local.box)
  assert.throws(() => parseClusters({ clusters: [{ ...cluster, box_2d: ['0', 0, 1, 1] }] }), /Invalid OCR/)
  assert.throws(() => parseClusters({ clusters: [cluster, cluster] }), /Invalid OCR/)
})

test('an incomplete side is eligible even if the other side has seven exact values', async () => {
  let calls = 0
  const partial = { ...local, side:'right' as const, values: {...local.values, note:''} }
  const scan = batchOCR(true, {
    localOCR: async () => [local,partial],
    aiOCR: async () => { calls++; return [local,partial] },
  })
  await Promise.all(Array.from({length:20},()=>scan(Uint8Array.of(1))))
  assert.equal(calls,4)
})
