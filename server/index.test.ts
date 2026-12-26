import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createApp, cropForAI } from './index'

test('health exposes only configuration status', async t => {
  const server = createApp('test-key').listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await new Promise<void>(resolve => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const result = await fetch('http://127.0.0.1:' + address.port + '/api/health')
  assert.deepEqual(await result.json(), { ok: true, aiConfigured: true })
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
