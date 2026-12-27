import { createWorker, PSM } from 'tesseract.js'
import { fields, type OcrWord, type WatermarkCluster } from '../types'
import { mapWordBox, preprocess } from '../utils/ocrPreprocess'
import { valid } from '../utils/reconcile'
import { expandToCard } from '../utils/boxExpand'
import { extractValues, locateValue, wordLines } from '../utils/tokenLocate'
import { heuristicOcr } from '../utils/heuristicOcr'

async function setup() {
  const assets = new URL('/ocr-assets/', self.location.origin)
  const worker = await createWorker('eng', undefined, {
    workerPath: new URL('worker.min.js', assets).href,
    corePath: assets.href,
    langPath: assets.href,
    workerBlobURL: false,
  })
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
  return worker
}

let engine: ReturnType<typeof setup> | undefined
async function scan(bytes: Uint8Array) {
  const image = await createImageBitmap(new Blob([bytes.slice()], { type: 'image/jpeg' }))
  const { width, height } = image
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  image.close()
  const top = Math.floor(height * 0.55)
  const split = Math.floor(width / 2)
  const clusters: WatermarkCluster[] = []
  try {
    const worker = await (engine ??= setup())
    for (const side of ['left', 'right'] as const) {
      const x = side === 'left' ? 0 : split
      const w = side === 'left' ? split : width - split
      if (!w) continue
      const region = context.getImageData(x, top, w, height - top)
      const processed = preprocess(region.data, w, height - top)
      const input = new OffscreenCanvas(processed.width, processed.height)
      input.getContext('2d')!.putImageData(new ImageData(processed.data, processed.width, processed.height), 0, 0)
      const { data } = await worker.recognize(await input.convertToBlob(), {}, { blocks: true })
      const words: OcrWord[] = []
      for (const block of data.blocks ?? []) for (const para of block.paragraphs) {
        for (const line of para.lines) for (const word of line.words) {
          const map = (bbox: typeof word.bbox) => mapWordBox(bbox, { x, y: top }, processed.scale, width, height)
          words.push({ text: word.text, confidence: word.confidence, box: map(word.bbox),
            symbols: word.symbols?.map(symbol => ({ text: symbol.text, confidence: symbol.confidence, box: map(symbol.bbox) })),
          })
        }
      }
      const boundaryWords = words.filter(word => (word.confidence ?? 0) >= 45)
      if (!boundaryWords.length) continue
      const rawText = wordLines(words).map(line => line.map(word => word.text).join(' ')).join('\n')
      const values = extractValues(rawText)
      if (!Object.keys(values).length) continue
      const exact = fields.every(field => values[field] && valid(field, values[field]!) && locateValue(words, field, values[field]!))
      clusters.push({ side, words, values, rawText, exact,
        box: expandToCard(boundaryWords, side, region, { x, y: top, fullWidth: width, fullHeight: height }),
      })
    }
  } catch {
    engine = undefined
  }
  return clusters.length ? clusters : heuristicOcr(context.getImageData(0, 0, width, height).data, width, height)
}

let queue = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<{ id: number; bytes: Uint8Array }>) => {
  queue = queue.then(async () => {
    try {
      self.postMessage({ id: data.id, clusters: await scan(data.bytes) })
    } catch {
      self.postMessage({ id: data.id, error: 'Unable to decode photo' })
    }
  })
}
