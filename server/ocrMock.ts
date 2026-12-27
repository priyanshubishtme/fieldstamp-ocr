import { createServer } from 'node:http'
import { createApp, serveStudio } from './index'
import { readVllmConfig } from './vllm'

const cluster = {
  side: 'left', box_2d: [0.15, 0.04, 0.75, 0.45],
  date: '', time: '', latitude: '', longitude: '', accuracy: '6.0000', elevation: '', note: '',
  locationText: '', rawText: 'ACC: 6.0000 m', backgroundStyle: 'solid', textColor: '#fff',
}
const content = JSON.stringify({ clusters: [cluster] })
const mock = createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404).end()
    return
  }
  request.resume()
  request.on('end', () => {
    if (process.env.OCR_MOCK_GPU_FAIL === '1') response.writeHead(503).end()
    else response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ message: { content } }],
    }))
  })
})
await new Promise<void>((resolve, reject) => {
  mock.once('error', reject)
  mock.listen(0, '127.0.0.1', resolve)
})
const address = mock.address()
if (!address || typeof address === 'string') throw new Error('Mock failed to bind')
const gpu = readVllmConfig({ VLLM_BASE_URL: 'http://127.0.0.1:' + address.port + '/v1', VLLM_MODEL: 'ocr-mock' })
const app = createApp('', {
  async create() { return { outputs: [{ type: 'text', text: content }] } },
}, gpu)
console.log('OCR mock mode is active. Both providers return fixtures.')
await serveStudio(app, Number(process.env.PORT || 5175))
