import { performance } from 'node:perf_hooks'
import sharp from 'sharp'
import { createApp } from './index'

const count = Number(process.argv[2] ?? 32)
if (!Number.isInteger(count) || count < 2 || count > 2000) throw new Error('Choose 2–2000 synthetic photos')
const app = createApp('')
const server = app.listen(0, '127.0.0.1')
await new Promise<void>((resolve, reject) => {
  server.once('listening', resolve)
  server.once('error', reject)
})
const address = server.address()
if (!address || typeof address === 'string') throw new Error('Benchmark server failed to bind')
const url = 'http://127.0.0.1:' + address.port + '/api/experimental/ocr?mode=cpu'

const makePhoto = (index: number) => sharp(Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000">' +
  '<rect width="1600" height="1000" fill="#aaa"/>' +
  [40, 840].map(x => '<rect x="' + x + '" y="690" width="720" height="270" fill="#222"/>' +
    '<text x="' + (x + 25) + '" y="750" font-family="Arial" font-size="45" fill="#fff">' +
    '<tspan x="' + (x + 25) + '">Date: 27-12-2026</tspan>' +
    '<tspan x="' + (x + 25) + '" dy="60">Lat: 25.918340</tspan>' +
    '<tspan x="' + (x + 25) + '" dy="60">ACC: 5.089 m</tspan>' +
    '<tspan x="' + (x + 25) + '" dy="60">Note: Site ' + index + '</tspan></text>').join('') +
  '</svg>',
)).jpeg({ quality: 90 }).toBuffer()

async function request(photo: Uint8Array) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo.slice() })
  if (!response.ok) throw new Error(await response.text())
  const result = await response.json()
  return result.provider === 'cpu' && result.clusters.length === 2 &&
    result.clusters.every((cluster: { accuracy: string }) => cluster.accuracy === '5.089')
}

try {
  const photos: Buffer[] = []
  for (let index = 0; index < count; index++) photos.push(await makePhoto(index))
  const start = performance.now()
  let cursor = 0
  let recognized = 0
  async function run() {
    while (cursor < photos.length) {
      const photo = photos[cursor++]
      if (await request(photo)) recognized++
    }
  }
  const runs = await Promise.allSettled([run(), run()])
  for (const result of runs) if (result.status === 'rejected') throw result.reason
  const elapsedSeconds = (performance.now() - start) / 1000
  console.log(JSON.stringify({
    photos: count, recognized, concurrentRequests: 2, seconds: Number(elapsedSeconds.toFixed(2)),
    photosPerHour: Math.round(count * 3600 / elapsedSeconds),
  }))
  if (recognized !== count) process.exitCode = 1
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()))
  await app.locals.closeCpuOcr()
}
