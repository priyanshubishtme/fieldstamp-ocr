import { fields, type WatermarkCluster } from '../types'

let worker: Worker | undefined
let nextId = 0
export function localOCR(bytes: Uint8Array) {
  const active = worker ??= new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' })
  const id = ++nextId
  return new Promise<WatermarkCluster[]>((resolve, reject) => {
    const listener = ({ data }: MessageEvent) => {
      if (data.id !== id) return
      active.removeEventListener('message', listener)
      if (data.error) reject(new Error(data.error))
      else resolve(data.clusters)
    }
    active.addEventListener('message', listener)
    active.postMessage({ id, bytes })
  })
}

export async function aiOCR(bytes: Uint8Array, local: WatermarkCluster[]) {
  if (local.length && local.every(cluster => cluster.exact)) return local
  const response = await fetch('/api/gemini/ocr', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes.slice() })
  if (!response.ok) throw new Error('AI OCR unavailable')
  const { clusters } = await response.json()
  return clusters.map((item: Record<string, unknown>): WatermarkCluster => {
    const [top, left, bottom, right] = item.box_2d as number[]
    if (!(top >= 0 && left >= 0 && bottom <= 1 && right <= 1 && bottom > top && right > left)) {
      throw new Error('Invalid OCR box')
    }
    const side = item.side === 'left' ? 'left' : 'right'
    const prior = local.find(cluster => cluster.side === side)
    const values = { ...prior?.values }
    for (const field of fields) if (typeof item[field] === 'string' && item[field]) values[field] = String(item[field])
    return {
      side, values, words: prior?.words ?? [], exact: false,
      rawText: String(item.rawText ?? ''), locationText: String(item.locationText ?? ''),
      backgroundStyle: item.backgroundStyle as WatermarkCluster['backgroundStyle'], textColor: String(item.textColor ?? ''),
      box: { x: left, y: 0.55 + top * 0.45, width: right - left, height: (bottom - top) * 0.45 },
    }
  }) as WatermarkCluster[]
}

export function batchOCR(aiConfigured: boolean) {
  let count = 0
  let calls = 0
  return async (bytes: Uint8Array) => {
    const clusters = await localOCR(bytes)
    count++
    if (aiConfigured && calls < Math.floor(count / 5) && (!clusters.length || clusters.some(c => !c.exact))) {
      calls++
      try {
        const result = await aiOCR(bytes, clusters)
        if (result.length) return { clusters: result, engine: 'AI OCR' }
      } catch {
        // Retain local results when the server is unavailable.
      }
    }
    return { clusters, engine: clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback' }
  }
}
