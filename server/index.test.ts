import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createApp, cropForAI } from './index'
import { fields } from '../src/types'
import { createServer } from 'node:http'
import { readVllmConfig } from './vllm'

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
  const bytes = Buffer.alloc(101 * 101 * 3, 255)
  bytes.fill(0, 0, 55 * 101 * 3)
  const input = await sharp(bytes, { raw: { width: 101, height: 101, channels: 3 } }).jpeg().toBuffer()
  const request = () => fetch(url + '/api/gemini/ocr', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: new Uint8Array(input) })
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

test('only bottom 45 percent reaches resized JPEG', async () => {
  const bytes = Buffer.alloc(100 * 100 * 3, 255)
  bytes.fill(0, 0, 55 * 100 * 3)
  const input = await sharp(bytes, { raw: { width: 100, height: 100, channels: 3 } }).png().toBuffer()
  const crop = sharp(await cropForAI(input))
  assert.equal((await crop.metadata()).width, 768)
  assert.equal((await crop.metadata()).height, 346)
  assert.equal((await crop.raw().toBuffer())[0], 255)
})

test('server CPU mode recognizes a watermark without a Gemini key or GPU', async t => {
  const app = createApp('')
  t.after(() => app.locals.closeCpuOcr())
  const url = await serve(app, cleanup => t.after(cleanup))
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="768" height="500">' +
    '<rect width="768" height="500" fill="white"/>' +
    '<rect x="14" y="320" width="345" height="140" fill="#222"/>' +
    '<text x="35" y="390" fill="white" font-family="Arial" font-size="40">ACC: 5.089 m</text></svg>'
  const body = new Uint8Array(await sharp(Buffer.from(image)).jpeg().toBuffer())
  const result = await fetch(url + '/api/experimental/ocr?mode=cpu', {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body,
  })
  assert.equal(result.status, 200)
  const { provider, cropTop, clusters } = await result.json()
  assert.equal(provider, 'cpu')
  assert.equal(cropTop, 0.55)
  assert.equal(clusters[0]?.accuracy, '5.089')
})

test('experimental OCR uses API by default and falls back from a loopback vLLM mock', async t => {
  const cluster = { ...Object.fromEntries(fields.map(field => [field, ''])), accuracy: '5.089',
    side: 'left', box_2d: [0.1, 0.1, 0.8, 0.4], locationText: '', rawText: 'ACC:5.089m',
    backgroundStyle: 'solid', textColor: '#fff' }
  let gpuCalls = 0, apiCalls = 0
  let behavior = 'success'
  let forwarded: { path?: string; auth?: string; body: any } | undefined
  const mock = createServer(async (req, res) => {
    gpuCalls++
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    forwarded = { path: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString()) }
    if (behavior === 'timeout') return
    if (behavior === 'fail') return res.writeHead(503).end()
    const content = behavior === 'invalid' ? '{"clusters":[{}]}' : JSON.stringify({ clusters: [cluster] })
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
  })
  t.after(() => { mock.closeAllConnections(); mock.close() })
  await new Promise<void>(resolve => mock.listen(0, '127.0.0.1', resolve))
  const address = mock.address()
  assert.ok(address && typeof address !== 'string')
  const gpu = readVllmConfig({ VLLM_BASE_URL: 'http://127.0.0.1:' + address.port + '/v1/', VLLM_MODEL: 'mock-vision',
    VLLM_API_KEY: 'test-secret' })!
  const api = { async create() {
    apiCalls++
    return { outputs: [{ type: 'text' as const, text: JSON.stringify({ clusters: [{ ...cluster, accuracy: '6.0000' }] }) }] }
  } }
  const url = await serve(createApp('', api, gpu), cleanup => t.after(cleanup))
  const raw = Buffer.alloc(101 * 101 * 3, 255)
  raw.fill(0, 0, 55 * 101 * 3)
  const input = new Uint8Array(await sharp(raw, { raw: { width: 101, height: 101, channels: 3 } }).jpeg().toBuffer())
  const post = (base: string, mode?: string, body = input) => fetch(base + '/api/experimental/ocr' + (mode ? '?mode=' + mode : ''), {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body,
  })
  assert.deepEqual(await (await fetch(url + '/api/experimental/ocr')).json(), { apiConfigured: true, gpuConfigured: true })
  assert.equal((await (await post(url)).json()).provider, 'api')
  assert.equal(gpuCalls, 0)
  const success = await (await post(url, 'gpu')).json()
  assert.deepEqual(success, { clusters: [cluster], cropTop: 55 / 101, provider: 'gpu' })
  assert.equal(apiCalls, 1)
  assert.equal(gpuCalls, 1)
  assert.equal(forwarded?.path, '/v1/chat/completions')
  assert.equal(forwarded?.auth, 'Bearer test-secret')
  assert.equal(forwarded?.body.model, 'mock-vision')
  assert.equal(forwarded?.body.response_format.type, 'json_schema')
  const data = forwarded?.body.messages[0].content[1].image_url.url
  assert.match(data, /^data:image\/jpeg;base64,/)
  const band = sharp(Buffer.from(data.split(',')[1], 'base64'))
  assert.deepEqual([(await band.metadata()).width, (await band.metadata()).height], [768, 350])
  assert.ok((await band.raw().toBuffer()).every(value => value > 245))
  for (const failed of ['fail', 'invalid']) {
    behavior = failed
    const fallback = await (await post(url, 'gpu')).json()
    assert.equal(fallback.provider, 'api')
    assert.equal(fallback.fallback, 'gpu-failed')
  }
  behavior = 'timeout'
  const fastTimeout = await serve(createApp('', api, { ...gpu, timeoutMs: 50 }), cleanup => t.after(cleanup))
  assert.equal((await (await post(fastTimeout, 'gpu')).json()).fallback, 'gpu-failed')
  const missing = await serve(createApp('', api), cleanup => t.after(cleanup))
  assert.equal((await (await post(missing, 'gpu')).json()).fallback, 'gpu-unconfigured')
  const offline = await serve(createApp(''), cleanup => t.after(cleanup))
  assert.equal((await post(offline, 'gpu')).status, 503)
  assert.equal((await post(url, 'gpu', Uint8Array.of(1))).status, 400)
  assert.equal((await post(url, 'unknown')).status, 400)
})
