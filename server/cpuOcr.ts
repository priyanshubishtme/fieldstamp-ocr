import { join } from 'node:path'
import sharp from 'sharp'
import { createWorker, PSM } from 'tesseract.js'
import { fields } from '../src/types'
import { preprocess } from '../src/utils/ocrPreprocess'
import { extractValues } from '../src/utils/tokenLocate'

export class CpuOcrBusy extends Error {}

export function createCpuOcr(englishRoot: string, parallelism = 2) {
  async function openWorker() {
    const worker = await createWorker('eng', undefined, {
      langPath: join(englishRoot, '4.0.0_best_int'),
      cacheMethod: 'none',
    })
    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      return worker
    } catch (error) {
      await worker.terminate()
      throw error
    }
  }

  const slots = Array.from({ length: parallelism }, () => ({
    busy: false, worker: undefined as ReturnType<typeof openWorker> | undefined,
  }))

  async function recognize(crop: Buffer) {
    const slot = slots.find(slot => !slot.busy)
    if (!slot) throw new CpuOcrBusy('CPU OCR is busy. Retry when a worker is available.')
    slot.busy = true
    try {
      const worker = await (slot.worker ??= openWorker())
      const { width, height } = await sharp(crop).metadata()
      if (!width || !height) throw new Error('Invalid watermark band')
      const clusters = []
      const split = Math.floor(width / 2)
      for (const side of ['left', 'right'] as const) {
        const x = side === 'left' ? 0 : split
        const halfWidth = side === 'left' ? split : width - split
        if (!halfWidth) continue
        const raw = await sharp(crop).extract({ left: x, top: 0, width: halfWidth, height }).ensureAlpha().raw().toBuffer()
        const { data, width: w, height: h } = preprocess(new Uint8ClampedArray(raw), halfWidth, height)
        const image = await sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
          raw: { width: w, height: h, channels: 4 },
        }).greyscale().withMetadata({ density: 150 }).png().toBuffer()
        const { data: result } = await worker.recognize(image, {}, { blocks: true })
        const words = (result.blocks ?? []).flatMap(block => block.paragraphs.flatMap(para =>
          para.lines.flatMap(line => line.words.filter(word => word.confidence >= 45))))
        const values = extractValues(result.text)
        if (!words.length || !Object.keys(values).length) continue
        const left = Math.min(...words.map(word => word.bbox.x0))
        const right = Math.max(...words.map(word => word.bbox.x1))
        const top = Math.min(...words.map(word => word.bbox.y0))
        const bottom = Math.max(...words.map(word => word.bbox.y1))
        clusters.push({
          ...Object.fromEntries(fields.map(field => [field, values[field] ?? ''])),
          side,
          box_2d: [top / h, (x + left * halfWidth / w) / width, bottom / h, (x + right * halfWidth / w) / width],
          rawText: result.text.trim(), locationText: '', backgroundStyle: 'transparent', textColor: '',
        })
      }
      return clusters
    } catch (error) {
      await slot.worker?.then(worker => worker.terminate()).catch(() => {})
      slot.worker = undefined
      throw error
    } finally {
      slot.busy = false
    }
  }

  async function close() {
    await Promise.all(slots.map(async slot => {
      const worker = slot.worker
      slot.worker = undefined
      await worker?.then(active => active.terminate()).catch(() => {})
    }))
  }

  return { recognize, close }
}
