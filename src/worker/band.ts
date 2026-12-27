import { fields, type WatermarkCluster } from '../types'
import { valid } from '../utils/reconcile'
import { parseClusters, type OcrUsage } from './ocrResponse'

export function exactLocal(cluster: WatermarkCluster) {
  const evidence = cluster.localValues ?? cluster.values
  return cluster.exact && fields.every(field => {
    const value = evidence[field]
    return !!value?.trim() && valid(field, value)
  })
}

// Decode into the same oriented coordinate system for both OCR engines.
// Only this canvas, never the source blob, can be encoded for Gemini.
export async function readBand(photo: Blob) {
  const image = await createImageBitmap(photo)
  try {
    const { width, height } = image
    const top = Math.floor(height * 0.55)
    if (!top) throw new Error('Photo too small for watermark OCR')
    const canvas = new OffscreenCanvas(width, height - top)
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, top, width, height - top, 0, 0, width, height - top)
    return { canvas, context, width, height, top }
  } finally {
    image.close()
  }
}

export async function requestGemini(photo: Blob, local: WatermarkCluster[]) {
  if (local.length && local.every(exactLocal)) return { clusters: local }
  const { canvas, height, top } = await readBand(photo)
  const crop = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
  if (crop.type !== 'image/jpeg') throw new Error('Cannot encode watermark JPEG')
  const response = await fetch('/api/gemini/ocr', {
    method: 'POST', body: crop, signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'image/jpeg', 'X-Photo-Height': String(height) },
  })
  if (!response.ok) throw new Error('AI OCR unavailable')
  const result = await response.json()
  const cropTop = top / height
  if (result.cropTop !== cropTop) throw new Error('Invalid OCR crop')
  const merged = new Map(local.map(cluster => [cluster.side, cluster]))
  for (const item of parseClusters(result)) {
    const [y, left, bottom, right] = item.box_2d
    const { side } = item
    const prior = merged.get(side)
    if (prior && exactLocal(prior)) continue
    const values = { ...prior?.values }
    for (const field of fields) if (item[field].trim() && valid(field, item[field])) values[field] = item[field]
    merged.set(side, {
      side, values, localValues: prior?.localValues ?? prior?.values ?? {},
      words: prior?.words ?? [], exact: false,
      localBox: prior?.words.length ? prior.localBox ?? prior.box : undefined,
      rawText: item.rawText || prior?.rawText || '', locationText: item.locationText || prior?.locationText,
      backgroundStyle: item.backgroundStyle, textColor: item.textColor,
      box: { x: left, y: cropTop + y * (1 - cropTop), width: right - left, height: (bottom - y) * (1 - cropTop) },
    })
  }
  return { clusters: [...merged.values()], usage: result.usage as OcrUsage | undefined }
}
