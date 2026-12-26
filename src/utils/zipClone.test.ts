import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { cloneZip, countPhotos, streamZip } from './zipClone'

test('six entries, one replacement, five byte-identical including folders', async () => {
  const zip = new JSZip()
  zip.folder('a/b')
  for (const name of ['a/b/1.jpg', 'a/b/2.jpg', 'a/3.jpg', 'readme.txt']) zip.file(name, Uint8Array.of(1,2,3))
  const source = await zip.generateAsync({ type: 'uint8array' })
  const edited = new Map([['a/b/1.jpg', Uint8Array.of(4)]])
  const result = await JSZip.loadAsync(await cloneZip(source, edited))
  assert.equal(Object.keys(result.files).length, 6)
  for (const [name, entry] of Object.entries(result.files)) {
    assert.deepEqual(await entry.async('uint8array'), edited.get(name) ?? await zip.files[name].async('uint8array'))
  }
})

test('large batch streams folders, binary entries and the report', async () => {
  const zip = new JSZip()
  for (let i = 0; i < 501; i++) zip.file('a/' + i + '.jpg', Uint8Array.of(i))
  zip.file('data.bin', Uint8Array.of(0,255))
  const file = new Blob([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })])
  assert.equal(await countPhotos(file), 501)
  const chunks: Uint8Array[] = []
  await streamZip(file, new Map([['a/1.jpg', Uint8Array.of(99)]]), Uint8Array.of(12), async data => { chunks.push(data) })
  const result = await JSZip.loadAsync(Buffer.concat(chunks))
  assert.equal(result.files['a/'].dir, true)
  assert.equal((await result.file('a/1.jpg')!.async('uint8array'))[0], 99)
  assert.deepEqual(await result.file('data.bin')!.async('uint8array'), Uint8Array.of(0,255))
  assert.ok(result.file('flags-report.xlsx'))
})
