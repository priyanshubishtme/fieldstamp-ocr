import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitJPEG, isExif, joinJPEG, restoreMetadata } from './jpegMeta'
import { mutateExif } from './exifMutate'

test('fill bytes survive independently of marker validation', () => {
  const filled = Uint8Array.of(255,216,255,255,254,0,3,42,255,255,218,0,2,255,217)
  assert.deepEqual(joinJPEG(splitJPEG(filled)), filled)
  assert.deepEqual(joinJPEG(splitJPEG(mutateExif(filled, { accuracy: '6' }).bytes).filter(part => !isExif(part))), filled)
  assert.throws(() => splitJPEG(Uint8Array.of(255,216,255,225,0,8,42)), /segment size/)
  assert.throws(() => splitJPEG(Uint8Array.of(255,216,255,218,0,8,42)), /segment size/)
})

function segment(marker: number, text: string) {
  return [255, marker, 0, text.length + 2, ...new TextEncoder().encode(text)]
}
const jpeg = Uint8Array.of(255, 216, ...segment(224, 'JFIF'), ...segment(225, 'http://ns.adobe.com/xap/1.0/'),
  ...segment(226, 'ICC_PROFILE'), ...segment(237, 'Photoshop IPTC'), ...segment(254, 'comment'),
  255, 218, 0, 2, 17, 255, 0, 255, 217)

test('GPS mutation keeps XMP, ICC, IPTC, COM and scan bytes', () => {
  assert.deepEqual(joinJPEG(splitJPEG(jpeg)), jpeg)
  const first = mutateExif(jpeg, { latitude: '10' }).bytes
  const output = mutateExif(first, { longitude: '-5.25' }).bytes
  const parts = splitJPEG(output)
  assert.equal(parts[2].marker, 225)
  assert.equal(parts.filter(isExif).length, 1)
  assert.deepEqual(joinJPEG(parts.filter(part => !isExif(part))), jpeg)
  assert.deepEqual(restoreMetadata(output, jpeg), output)
})

test('real JPEG re-encode retains every private APP and comment segment through a GPS patch', async () => {
  const { default: sharp } = await import('sharp')
  const source = sharp({create:{ width:32, height:24, channels:3, background:'#227744' }})
  const encoded = new Uint8Array(await source.jpeg().toBuffer())
  const privateParts = splitJPEG(jpeg).filter(({marker}) => marker > 224)
  const [start, app0, ...image] = splitJPEG(encoded)
  const original = joinJPEG([start, app0, ...privateParts, ...image])
  const output = mutateExif(restoreMetadata(original, encoded), {latitude:'-12.24'}).bytes
  assert.deepEqual(splitJPEG(output).filter(part => part.marker > 224 && !isExif(part)), privateParts)
  assert.equal((await sharp(output).metadata()).width, 32)
})
