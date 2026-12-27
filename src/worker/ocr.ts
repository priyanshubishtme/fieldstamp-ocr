import { fields, type WatermarkCluster } from '../types'
import { valid } from '../utils/reconcile'
import { parseClusters, type OcrUsage } from './ocrResponse'

let worker: Worker | undefined
let nextId = 0
export function localOCR(bytes: Uint8Array) {
  const active = worker ??= new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' })
  const id = ++nextId
  return new Promise<WatermarkCluster[]>((resolve, reject) => {
    const cleanup = () => {
      active.removeEventListener('message', listener)
      active.removeEventListener('error', failed)
    }
    const failed = () => {
      cleanup()
      if (worker === active) {
        active.terminate()
        worker = undefined
      }
      reject(new Error('Local OCR worker failed'))
    }
    const listener = ({ data }: MessageEvent) => {
      if (data.id !== id) return
      cleanup()
      if (data.error) reject(new Error(data.error))
      else resolve(data.clusters)
    }
    active.addEventListener('message', listener)
    active.addEventListener('error', failed)
    active.postMessage({ id, bytes })
  })
}

export async function aiOCR(bytes: Uint8Array, local: WatermarkCluster[], onUsage?: (usage: OcrUsage) => void) {
  if (local.length && local.every(cluster => cluster.exact)) return local
  const response = await fetch('/api/gemini/ocr', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes.slice() })
  if (!response.ok) throw new Error('AI OCR unavailable')
  const result = await response.json()
  const { cropTop, usage } = result
  if (typeof cropTop !== 'number' || cropTop < 0 || cropTop > 0.55 || !Number.isFinite(cropTop)) {
    throw new Error('Invalid OCR crop')
  }
  const merged = new Map(local.map(cluster => [cluster.side, cluster]))
  for (const item of parseClusters(result)) {
    const [top, left, bottom, right] = item.box_2d
    const { side } = item
    const prior = local.find(cluster => cluster.side === side)
    if (prior?.exact) continue
    const values = { ...prior?.values }
    for (const field of fields) if (item[field].trim() && valid(field, item[field])) values[field] = item[field]
    merged.set(side, {
      side, values, localValues: prior?.localValues ?? prior?.values ?? {}, words: prior?.words ?? [], exact: false,
      localBox: prior?.words.length ? prior.localBox ?? prior.box : undefined,
      rawText: item.rawText || prior?.rawText || '', locationText: item.locationText || prior?.locationText,
      backgroundStyle: item.backgroundStyle, textColor: item.textColor,
      box: { x: left, y: cropTop + top * (1 - cropTop), width: right - left, height: (bottom - top) * (1 - cropTop) },
    })
  }
  if (usage) onUsage?.(usage)
  return [...merged.values()]
}

export const maxAutomaticAiAttempts = 25

export function batchOCR(aiEnabled: boolean, engines = { localOCR, aiOCR }) {
  let count = 0
  let calls = 0
  return async (bytes: Uint8Array) => {
    const clusters = await engines.localOCR(bytes)
    count++
    if (aiEnabled && calls < Math.min(maxAutomaticAiAttempts, Math.floor(count / 5)) &&
        (!clusters.length || clusters.some(c => !c.exact))) {
      calls++
      try {
        let usage: OcrUsage | undefined
        const result = await engines.aiOCR(bytes, clusters, value => { usage = value })
        if (result.length) return { clusters: result, engine: 'AI OCR', aiAttempted: true, usage }
      } catch {
        // Retain local results when the server is unavailable.
      }
      return { clusters, engine: clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback', aiAttempted: true, usage: undefined }
    }
    return { clusters, engine: clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback', aiAttempted: false, usage: undefined }
  }
}
