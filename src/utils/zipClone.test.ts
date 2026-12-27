import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { BlobReader, Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js'
import { cloneZip, countPhotos, readPhotos, streamZip } from './zipClone'

test('six entries, one replacement, five byte-identical including folders', async () => {
  const zip = new JSZip()
  zip.folder('a/b')
  for (const name of ['a/b/1.jpg', 'a/b/2.jpg', 'a/3.jpg', 'readme.txt']) zip.file(name, Uint8Array.of(1,2,3))
  const source = await zip.generateAsync({ type: 'uint8array' })
  const paths: string[] = []
  await readPhotos(new Blob([source.slice()]), 3, async path => { paths.push(path) })
  assert.deepEqual(paths, ['a/b/1.jpg', 'a/b/2.jpg', 'a/3.jpg'])
  const edited = new Map([['a/b/1.jpg', Uint8Array.of(4)]])
  const result = await JSZip.loadAsync(await cloneZip(source, edited))
  assert.equal(Object.keys(result.files).length, 6)
  for (const [name, entry] of Object.entries(result.files)) {
    assert.deepEqual(await entry.async('uint8array'), edited.get(name) ?? await zip.files[name].async('uint8array'))
  }
})

test('ambiguous entries and collisions with the report are rejected', async () => {
  const zip = new JSZip()
  zip.file('a/../photo.jpg', 'a', { createFolders: false })
  zip.file('photo.jpg', 'b')
  await assert.rejects(cloneZip(await zip.generateAsync({ type: 'uint8array' }), new Map()), /Ambiguous ZIP path/)
  const reportZip = new JSZip()
  reportZip.file('FLAGS-REPORT.xlsx', 'existing')
  const bytes = await reportZip.generateAsync({ type: 'arraybuffer' })
  await assert.rejects(cloneZip(new Uint8Array(bytes), new Map(), Uint8Array.of(1)), /already contains/)
  await assert.rejects(streamZip(new Blob([bytes]), new Map(), Uint8Array.of(1), async () => {}), /already contains/)
})

test('2,000-photo batch streams folders, binary entries and the report', async () => {
  const zip = new JSZip()
  const total = 2000
  for (let i = 0; i < total; i++) zip.file('a/' + i + '.jpg', Uint8Array.of(i))
  zip.file('data.bin', Uint8Array.of(0,255))
  const file = new Blob([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })])
  assert.equal(await countPhotos(file), total)
  let visited = 0
  await readPhotos(file, total, async (path, bytes) => {
    assert.equal(bytes[0], Number(path.match(/\d+/)![0]) % 256)
    visited++
  })
  assert.equal(visited, total)
  const chunks: Uint8Array[] = []
  await streamZip(file, new Map([['a/1.jpg', Uint8Array.of(99)]]), Uint8Array.of(12), async data => { chunks.push(data) })
  const result = await JSZip.loadAsync(Buffer.concat(chunks))
  assert.equal(result.files['a/'].dir, true)
  assert.equal((await result.file('a/1.jpg')!.async('uint8array'))[0], 99)
  assert.deepEqual(await result.file('data.bin')!.async('uint8array'), Uint8Array.of(0,255))
  assert.ok(result.file('flags-report.xlsx'))
  for (let index = 0; index < total; index++) {
    const entry = result.file('a/' + index + '.jpg')!
    assert.equal((await entry.async('uint8array'))[0], index === 1 ? 99 : index % 256)
  }
})

test('a ZIP64 source remains readable and preserves untouched payloads on export', async () => {
  const input = new Uint8ArrayWriter()
  const original = new ZipWriter(input, { zip64: true, level: 0, useWebWorkers: false })
  await original.add('survey.jpg', new Uint8ArrayReader(Uint8Array.of(3, 4)))
  const file = new Blob([await original.close(undefined, { zip64: true })])
  const parts: Uint8Array[] = []
  await readPhotos(file, 1, async (_name, bytes) => { assert.deepEqual(bytes, Uint8Array.of(3, 4)) })
  await streamZip(file, new Map(), Uint8Array.of(9), async chunk => { parts.push(chunk.slice()) })
  const result = new ZipReader(new BlobReader(new Blob(parts.map(part => part.slice()))))
  try {
    const entries = await result.getEntries()
    const entry = entries.find(item => item.filename === 'survey.jpg')
    assert.ok(entry && !entry.directory)
    assert.deepEqual(await entry.getData(new Uint8ArrayWriter()), Uint8Array.of(3, 4))
    assert.ok(entries.some(item => item.filename === 'flags-report.xlsx'))
  } finally { await result.close() }
})
