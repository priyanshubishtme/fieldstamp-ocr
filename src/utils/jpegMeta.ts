export interface Segment {
  marker: number
  bytes: Uint8Array
}

export function binary(bytes: Uint8Array) {
  let result = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    result += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return result
}

export function splitJPEG(bytes: Uint8Array): Segment[] {
  if (bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Expected JPEG')
  const segments: Segment[] = [{ marker: 216, bytes: bytes.subarray(0, 2) }]
  let offset = 2
  while (offset < bytes.length) {
    const start = offset
    if (bytes[offset++] !== 255) throw new Error('Invalid JPEG marker')
    while (bytes[offset] === 255) offset++
    const marker = bytes[offset++]
    if (marker === 217) {
      segments.push({ marker, bytes: bytes.subarray(start) })
      return segments
    }
    if (!marker || marker === 216 || (marker >= 208 && marker <= 215)) throw new Error('Invalid JPEG marker')
    if (marker === 1) {
      segments.push({ marker, bytes: bytes.subarray(start, offset) })
      continue
    }
    const size = bytes[offset] * 256 + bytes[offset + 1]
    if (!(size >= 2) || offset + size > bytes.length) throw new Error('Invalid JPEG segment size')
    if (marker === 218) {
      segments.push({ marker, bytes: bytes.subarray(start) })
      return segments
    }
    offset += size
    segments.push({ marker, bytes: bytes.subarray(start, offset) })
  }
  throw new Error('Missing JPEG scan')
}

export function payload(segment: Segment) {
  let offset = 1
  while (segment.bytes[offset] === 255) offset++
  return segment.bytes.subarray(offset + 3)
}

export function isExif(segment: Segment) {
  return segment.marker === 225 && binary(payload(segment).subarray(0, 6)) === 'Exif\0\0'
}

export function joinJPEG(segments: Segment[]) {
  const result = new Uint8Array(segments.reduce((total, part) => total + part.bytes.length, 0))
  let offset = 0
  for (const { bytes } of segments) {
    result.set(bytes, offset)
    offset += bytes.length
  }
  return result
}

export function replaceExif(original: Uint8Array, exif: string) {
  const parts = splitJPEG(original).filter(segment => !isExif(segment))
  const size = exif.length + 2
  if (size > 65535) throw new Error('EXIF exceeds JPEG APP1 capacity')
  const bytes = new Uint8Array(size + 2)
  bytes.set([255, 225, size >> 8, size & 255])
  for (let i = 0; i < exif.length; i++) bytes[i + 4] = exif.charCodeAt(i)
  let index = 1
  parts.forEach((part, i) => { if (part.marker === 224) index = i + 1 })
  parts.splice(index, 0, { marker: 225, bytes })
  return joinJPEG(parts)
}

export function restoreMetadata(original: Uint8Array, encoded: Uint8Array) {
  const metadata = ({ marker }: Segment) => (marker >= 225 && marker <= 239) || marker === 254
  const saved = splitJPEG(original).filter(metadata)
  const image = splitJPEG(encoded).filter(part => !metadata(part))
  let index = 1
  while (image[index]?.marker === 224) index++
  image.splice(index, 0, ...saved)
  return joinJPEG(image)
}
