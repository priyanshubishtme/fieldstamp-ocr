import { fields, type WatermarkCluster } from '../types'
import { valid } from '../utils/reconcile'
import { locateValue } from '../utils/tokenLocate'
import { parseClusters, type OcrUsage } from './ocrResponse'

const workers: { worker: Worker; pending: number }[] = []
export const browserOcrParallelism = typeof navigator === 'undefined' ? 2 :
  Math.max(2, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)))
let nextId = 0
export function localOCR(bytes: Uint8Array) {
  let slot = workers.find(item => item.pending === 0)
  if (!slot && workers.length < browserOcrParallelism) {
    slot = { worker: new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' }), pending: 0 }
    workers.push(slot)
  }
  const entry = slot ?? workers.reduce((best, item) => item.pending < best.pending ? item : best)
  const active = entry.worker
  entry.pending++
  const id = ++nextId
  return new Promise<WatermarkCluster[]>((resolve, reject) => {
    const cleanup = () => {
      entry.pending--
      active.removeEventListener('message', listener)
      active.removeEventListener('error', failed)
    }
    const failed = () => {
      cleanup()
      const index = workers.indexOf(entry)
      if (index !== -1) {
        active.terminate()
        workers.splice(index, 1)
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
  const response = await fetch('/api/gemini/ocr', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes.slice(), signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error('AI OCR unavailable')
  const result = await response.json()
  if (result.usage) onUsage?.(result.usage)
  return mapRemoteClusters(result, local)
}

function mapRemoteClusters(result: { cropTop: number; words?: Partial<Record<'left' | 'right', WatermarkCluster['words']>> }, local: WatermarkCluster[] = []) {
  const { cropTop } = result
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
    const words = prior?.words ?? result.words?.[side] ?? []
    const exact = !!result.words && fields.every(field => values[field] && locateValue(words, field, values[field]!))
    merged.set(side, {
      side, values, localValues: prior?.localValues ?? prior?.values ?? (result.words ? values : {}),
      words, exact,
      localBox: prior?.words.length ? prior.localBox ?? prior.box : undefined,
      rawText: item.rawText || prior?.rawText || '', locationText: item.locationText || prior?.locationText,
      backgroundStyle: item.backgroundStyle, textColor: item.textColor,
      box: { x: left, y: cropTop + top * (1 - cropTop), width: right - left, height: (bottom - top) * (1 - cropTop) },
    })
  }
  return [...merged.values()]
}

export const maxAutomaticAiAttempts = 25

export function batchOCR(aiEnabled: boolean, engines: Partial<{ localOCR: typeof localOCR; aiOCR: typeof aiOCR }> = {}) {
  let count = 0
  let calls = 0
  return async (bytes: Uint8Array) => {
    const clusters = await (engines.localOCR ?? localOCR)(bytes)
    count++
    if (aiEnabled && calls < Math.min(maxAutomaticAiAttempts, Math.floor(count / 5)) &&
        (!clusters.length || clusters.some(c => !c.exact))) {
      calls++
      try {
        let usage: OcrUsage | undefined
        const result = await (engines.aiOCR ?? aiOCR)(bytes, clusters, value => { usage = value })
        if (result.length) return { clusters: result, engine: 'AI OCR', aiAttempted: true, usage }
      } catch {
        // Retain local results when the server is unavailable.
      }
      return { clusters, engine: clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback', aiAttempted: true, usage: undefined }
    }
    return { clusters, engine: clusters.some(c => c.words.length) ? 'Local OCR' : 'Pixel fallback', aiAttempted: false, usage: undefined }
  }
}
