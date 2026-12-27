import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createApp } from './index'
import { fields } from '../src/types'

async function serve(app: ReturnType<typeof createApp>, after: (cleanup: () => void) => void) {
  const server = app.listen(0, '127.0.0.1')
  after(() => { server.close() })
  await new Promise<void>(resolve => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return 'http://127.0.0.1:' + address.port
}

test('health exposes only configuration status', async t => {
  const server = createApp('test-key').listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await new Promise<void>(resolve => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const result = await fetch('http://127.0.0.1:' + address.port + '/api/health')
  assert.deepEqual(await result.json(), { ok: true, aiConfigured: true })
})

test('provider receives only the cropped JPEG and validated low-resolution schema request', async t => {
  const cluster = { ...Object.fromEntries(fields.map(field => [field, ''])), accuracy: '6.0000',
    side: 'left', box_2d: [0.1, 0.1, 0.8, 0.4], locationText: '', rawText: 'ACC:6.0000m',
    backgroundStyle: 'solid', textColor: '#fff' }
  let badResponse = false
  const url = await serve(createApp('', {
    async create(request) {
      assert.equal(request.model, 'gemini-2.5-flash-lite')
      assert.equal(request.store, false)
      assert.equal(request.response_mime_type, 'application/json')
      assert.equal(request.generation_config?.max_output_tokens, 768)
      assert.ok(request.response_format)
      assert.ok(Array.isArray(request.input))
      const image = request.input.find(value => 'type' in value && value.type === 'image')
      assert.equal(image?.type, 'image')
      assert.equal(image.resolution, 'low')
      const crop = sharp(Buffer.from(image.data!, 'base64'))
      const { width, height } = await crop.metadata()
      assert.deepEqual([width, height], [768, 350])
      assert.ok((await crop.raw().toBuffer()).every(value => value > 245))
      return {
        outputs: [{ type: 'text', text: JSON.stringify({ clusters: [{ ...cluster, side: badResponse ? 'unknown' : 'left' }] }) }],
        usage: { total_input_tokens: 100, total_output_tokens: 75 },
      }
    },
  }), cleanup => t.after(cleanup))
  const bytes = Buffer.alloc(101 * 46 * 3, 255)
  const input = await sharp(bytes, { raw: { width: 101, height: 46, channels: 3 } }).jpeg().toBuffer()
  const request = () => fetch(url + '/api/gemini/ocr', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Photo-Height': '101' }, body: new Uint8Array(input) })
  const response = await request()
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { clusters: [cluster], cropTop: 55 / 101, usage: { inputTokens: 100, outputTokens: 75 } })
  badResponse = true
  assert.equal((await request()).status, 502)
  const offline = await serve(createApp(''), cleanup => t.after(cleanup))
  assert.deepEqual(await (await fetch(offline + '/api/health')).json(), { ok: true, aiConfigured: false })
})

test('local OCR assets are available when Gemini is disabled', async t => {
  const url = await serve(createApp(''), cleanup => t.after(cleanup))
  for (const file of ['worker.min.js', 'tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz']) {
    const response = await fetch(url + '/ocr-assets/' + file)
    assert.equal(response.status, 200, file)
    assert.ok((await response.arrayBuffer()).byteLength > 10000, file)
  }
  assert.equal((await fetch(url + '/ocr-assets/package.json')).status, 404)
  assert.equal((await fetch(url + '/api/gemini/ocr', { method: 'POST' })).status, 503)
})

test('rejects an uncropped frame or missing band metadata before any provider call', async t => {
  let calls = 0
  const url = await serve(createApp('', { async create() { calls++; return { outputs: [] } } }), cleanup => t.after(cleanup))
  const image = await sharp({create: { width: 100, height: 100, channels: 3, background: '#fff' }}).jpeg().toBuffer()
  for (const height of ['', '100', 'NaN', '-1']) {
    const response = await fetch(url + '/api/gemini/ocr', {
      method:'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Photo-Height': height }, body: new Uint8Array(image),
    })
    assert.equal(response.status, 400)
  }
  assert.equal(calls, 0)
})
