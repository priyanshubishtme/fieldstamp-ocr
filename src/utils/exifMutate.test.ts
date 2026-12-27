import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mutateExif, readExif } from './exifMutate'
import piexif from 'piexifjs'
import { replaceExif } from './jpegMeta'

test('no-op retains identity and signed longitude leaves unrelated tags intact', () => {
  const original = replaceExif(empty, piexif.dump({ '0th': { 271: 'Camera', 274: 6 } }))
  assert.equal(mutateExif(original, {}).bytes, original)
  const exif = readExif(mutateExif(original, { longitude: '-4.50' }).bytes)
  assert.equal(exif.GPS[3], 'W')
  assert.deepEqual(exif.GPS[4], [[4,1], [30,1], [0,1000000]])
  assert.equal(exif['0th'][271], 'Camera')
  assert.equal(exif['0th'][274], 6)
})

const empty = Uint8Array.of(255, 216, 255, 218, 0, 2, 255, 217)
test('date and time patch independently and preserve GPS rationals', () => {
  const initial = mutateExif(empty, { date: '12-02-2024', time: '3:15 PM', elevation: '-4.5', accuracy: '6.0000', latitude: '-12.25' })
  const day = mutateExif(initial.bytes, { date: '2025-01-01' })
  assert.equal(readExif(day.bytes).Exif[36867], '2025:01:01 15:15:00')
  const clock = mutateExif(day.bytes, { time: '08:01:03' })
  const exif = readExif(clock.bytes)
  assert.equal(exif['0th'][306], '2025:01:01 08:01:03')
  assert.equal(exif.Exif[36868], exif['0th'][306])
  assert.deepEqual(exif.GPS, readExif(initial.bytes).GPS)
  assert.equal(exif.GPS[1], 'S')
  assert.equal(exif.GPS[5], 1)
  assert.deepEqual(exif.GPS[31], [6000000, 1000000])
})
