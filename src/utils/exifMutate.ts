import piexif from 'piexifjs'
import type { FieldMap } from '../types'
import { binary, isExif, payload, replaceExif, splitJPEG } from './jpegMeta'
import { numeric, parseDate, parseTime } from './reconcile'

export function readExif(bytes: Uint8Array) {
  const segment = splitJPEG(bytes).find(isExif)
  return segment ? piexif.load(binary(payload(segment))) : { '0th': {}, Exif: {}, GPS: {} } as ReturnType<typeof piexif.load>
}

export function phoneStorage(path: string, bytes: Uint8Array) {
  if (/phone|storage|whatsapp|gallery/i.test(path)) return true
  const exif = readExif(bytes)
  const camera = [exif['0th'][271], exif['0th'][272], exif['0th'][305]].join(' ')
  return /iphone|samsung|pixel \d|huawei|xiaomi|oneplus|oppo|vivo|android|whatsapp|motorola|sm-[a-z]/i.test(camera)
    && !exif.GPS[2] && !exif.GPS[4]
}

function rational(value: number) {
  const denominator = Math.min(1000000, Math.floor(4294967295 / Math.max(1, value)))
  if (!denominator) throw new Error('GPS value out of range')
  return [Math.round(value * denominator), denominator]
}

function dms(value: number) {
  const microseconds = Math.round(Math.abs(value) * 3600000000)
  return [[Math.floor(microseconds / 3600000000), 1], [Math.floor(microseconds / 60000000) % 60, 1],
    [microseconds % 60000000, 1000000]]
}

export function mutateExif(original: Uint8Array, changed: Partial<FieldMap>) {
  const updatedTags: string[] = []
  if (Object.keys(changed).every(key => key === 'note')) return { bytes: original, updatedTags }
  const exif = readExif(original)
  const gps = exif.GPS
  for (const field of ['latitude', 'longitude'] as const) {
    if (!changed[field]) continue
    const value = numeric(changed[field])
    const lat = field === 'latitude'
    if (!Number.isFinite(value) || Math.abs(value) > (lat ? 90 : 180)) continue
    const key = lat ? 2 : 4
    gps[key] = dms(value)
    gps[key - 1] = lat ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E')
    const name = lat ? 'GPSLatitude' : 'GPSLongitude'
    updatedTags.push(name, name + 'Ref')
  }
  for (const field of ['accuracy', 'elevation'] as const) {
    const text = changed[field]
    if (!text) continue
    const value = numeric(text) * (/km\s*$/i.test(text) ? 1000 : /ft\s*$/i.test(text) ? 0.3048 : 1)
    if (!Number.isFinite(value)) continue
    if (field === 'accuracy' && value >= 0) {
      gps[31] = rational(value)
      updatedTags.push('GPSHPositioningError')
    } else if (field === 'elevation') {
      gps[6] = rational(Math.abs(value))
      gps[5] = value < 0 ? 1 : 0
      updatedTags.push('GPSAltitude', 'GPSAltitudeRef')
    }
  }
  const date = changed.date && parseDate(changed.date)
  const time = changed.time && parseTime(changed.time)
  if (date || time) {
    const targets = [
      [exif.Exif, 36867, 'DateTimeOriginal'], [exif.Exif, 36868, 'DateTimeDigitized'], [exif['0th'], 306, 'DateTime'],
    ] as const
    const prior = targets.map(([ifd, key]) => String(ifd[key] ?? ''))
    const timestamp = /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/
    targets.forEach(([ifd, key, name], index) => {
      const existing = timestamp.test(prior[index]) ? prior[index] : prior.find(value => timestamp.test(value))
      const day = date || existing?.slice(0, 10)
      const clock = time || existing?.slice(11)
      if (!day || !clock) return
      ifd[key] = day + ' ' + clock
      updatedTags.push(name)
    })
  }
  return { bytes: updatedTags.length ? replaceExif(original, piexif.dump(exif)) : original, updatedTags }
}
