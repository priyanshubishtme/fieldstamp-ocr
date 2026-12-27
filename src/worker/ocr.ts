import type { EditSettings, PhotoRecord, WatermarkCluster } from '../types'
import { exactLocal, type requestGemini } from './band'
import type { OcrUsage } from './ocrResponse'
import type { generateBatch } from '../demo/generateBatch'

type PhotoInput = Pick<PhotoRecord, 'path' | 'original' | 'clusters' | 'correction' | 'engine'>
interface Tasks {
  scan: { photo: Blob }
  gemini: { photo: Blob; local: WatermarkCluster[] }
  render: { input: PhotoInput; settings: EditSettings }
  demo: Record<never, never>
}
interface Results {
  scan: WatermarkCluster[]
  gemini: Awaited<ReturnType<typeof requestGemini>>
  render: Omit<PhotoRecord, keyof PhotoInput | 'settings' | 'output'> & { output?: Uint8Array }
  demo: Awaited<ReturnType<typeof generateBatch>>
}
export type Task = { [K in keyof Tasks]: { id: number; kind: K } & Tasks[K] }[keyof Tasks]

const workers: { worker: Worker; pending: number }[] = []
export const browserOcrParallelism = typeof navigator === 'undefined' ? 2 :
  Math.max(2, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)))
let nextId = 0
function submit<K extends keyof Tasks>(kind: K, payload: Tasks[K]) {
  let slot = workers.find(item => item.pending === 0)
  if (!slot && workers.length < browserOcrParallelism) {
    slot = { worker: new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' }), pending: 0 }
    workers.push(slot)
  }
  const entry = slot ?? workers.reduce((best, item) => item.pending < best.pending ? item : best)
  const active = entry.worker
  entry.pending++
  const id = ++nextId
  return new Promise<Results[K]>((resolve, reject) => {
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
      else resolve(data.result)
    }
    active.addEventListener('message', listener)
    active.addEventListener('error', failed)
    try { active.postMessage({ id, kind, ...payload }) }
    catch (error) { cleanup(); reject(error) }
  })
}

function photoBlob(bytes: Uint8Array) {
  return new Blob([bytes.buffer instanceof ArrayBuffer ? bytes as Uint8Array<ArrayBuffer> : bytes.slice()], {type:'image/jpeg'})
}

export const generateDemo = () => submit('demo', {})
export const localOCR = (bytes: Uint8Array) => submit('scan', { photo: photoBlob(bytes) })

export async function renderInWorker(input: PhotoInput, settings: EditSettings): Promise<PhotoRecord> {
  const { original, path, correction, clusters, engine } = input
  const result = await submit('render', {
    input: {path, correction, clusters, engine, original: original instanceof Blob ? original : photoBlob(original)},
    settings,
  })
  // Structured cloning changes object identity. Preserve the editor's draft and the no-edit byte reference.
  return { path, correction, clusters, engine, original, settings, ...result, output: result.output ?? original }
}

export async function aiOCR(bytes: Uint8Array, local: WatermarkCluster[], onUsage?: (usage: OcrUsage) => void) {
  if (local.length && local.every(exactLocal)) return local
  const result = await submit('gemini', { photo: photoBlob(bytes), local })
  if (result.usage) onUsage?.(result.usage)
  return result.clusters
}

export const maxAutomaticAiAttempts = 25

export function batchOCR(aiEnabled: boolean, engines: Partial<{ localOCR: typeof localOCR; aiOCR: typeof aiOCR }> = {}) {
  let count = 0
  let calls = 0
  return async (bytes: Uint8Array) => {
    const clusters = await (engines.localOCR ?? localOCR)(bytes)
    count++
    if (aiEnabled && calls < Math.min(maxAutomaticAiAttempts, Math.floor(count / 5)) &&
        (!clusters.length || !clusters.every(exactLocal))) {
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
