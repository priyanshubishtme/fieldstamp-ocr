import express from 'express'
import sharp from 'sharp'
import { GoogleGenAI, type Interactions } from '@google/genai'
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fields } from '../src/types'
import { parseClusters } from '../src/worker/ocrResponse'
import { readVllmConfig, recognizeWithVllm, type VllmConfig } from './vllm'
import { CpuOcrBusy, createCpuOcr } from './cpuOcr'

const require = createRequire(import.meta.url)
const tesseractRoot = dirname(require.resolve('tesseract.js/package.json'))
const coreRoot = dirname(createRequire(join(tesseractRoot, 'package.json')).resolve('tesseract.js-core/package.json'))
const englishRoot = dirname(require.resolve('@tesseract.js-data/eng/package.json'))

type OcrProvider = {
  create(request: Interactions.CreateModelInteractionParamsNonStreaming):
    Promise<Pick<Interactions.Interaction, 'outputs' | 'usage'>>
}

const properties = {
  ...Object.fromEntries([...fields, 'locationText', 'rawText', 'textColor'].map(name => [name, { type: 'string' }])),
  side: { type: 'string', enum: ['left', 'right'] },
  box_2d: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4 },
  backgroundStyle: { type: 'string', enum: ['transparent', 'semi-transparent', 'solid'] },
}
const responseSchema = {
  type: 'object', required: ['clusters'], properties: {
    clusters: { type: 'array', items: { type: 'object', properties, required: Object.keys(properties) } },
  },
}
const prompt = 'Read only watermark cards. Return one cluster per card. Use empty strings for absent fields. Preserve printed digits and precision. box_2d is [ymin,xmin,ymax,xmax] normalized to 0..1 within this crop. Include all lines in rawText.'

async function prepareCrop(bytes: Buffer) {
  const image = sharp(bytes, { limitInputPixels: 64000000 })
  const { width, height, orientation } = await image.metadata()
  if (!width || !height) throw new Error('Invalid image')
  const rotated = orientation && orientation >= 5
  const w = rotated ? height : width
  const h = rotated ? width : height
  const top = Math.floor(h * 0.55)
  const crop = await image.rotate().extract({ left: 0, top, width: w, height: h - top })
    .resize({ width: 768 }).jpeg({ quality: 82 }).toBuffer()
  return { crop, cropTop: top / h }
}

export async function cropForAI(bytes: Buffer) {
  return (await prepareCrop(bytes)).crop
}

async function recognize(provider: OcrProvider, crop: Buffer) {
  const result = await provider.create({
    model: 'gemini-2.5-flash-lite', store: false, response_format: responseSchema,
    response_mime_type: 'application/json',
    generation_config: { max_output_tokens: 768 },
    input: [
      { type: 'text', text: prompt },
      { type: 'image', data: crop.toString('base64'), mime_type: 'image/jpeg', resolution: 'low' },
    ],
  })
  const output = result.outputs?.findLast(item => item.type === 'text')
  if (output?.type !== 'text' || !output.text) throw new Error('Empty OCR response')
  return {
    clusters: parseClusters(JSON.parse(output.text)),
    usage: result.usage && {
      inputTokens: result.usage.total_input_tokens,
      outputTokens: result.usage.total_output_tokens,
      thoughtTokens: result.usage.total_thought_tokens,
    },
  }
}

export function createApp(apiKey = process.env.GEMINI_API_KEY, provider?: OcrProvider, gpu?: VllmConfig) {
  const app = express()
  const cpu = createCpuOcr(englishRoot)
  app.locals.closeCpuOcr = cpu.close
  const ai = provider ?? (apiKey ? new GoogleGenAI({ apiKey }).interactions : undefined)
  const localOcrFiles = {
    'worker.min.js': join(tesseractRoot, 'dist', 'worker.min.js'),
    'tesseract-core-lstm.wasm.js': join(coreRoot, 'tesseract-core-lstm.wasm.js'),
    'tesseract-core-simd-lstm.wasm.js': join(coreRoot, 'tesseract-core-simd-lstm.wasm.js'),
    'tesseract-core-lstm.wasm': join(coreRoot, 'tesseract-core-lstm.wasm'),
    'tesseract-core-simd-lstm.wasm': join(coreRoot, 'tesseract-core-simd-lstm.wasm'),
    'eng.traineddata.gz': join(englishRoot, '4.0.0_best_int', 'eng.traineddata.gz'),
  } satisfies Record<string, string>
  app.get('/ocr-assets/:file', (request, response) => {
    const file = request.params.file
    if (!Object.hasOwn(localOcrFiles, file)) return response.sendStatus(404)
    response.sendFile(localOcrFiles[file as keyof typeof localOcrFiles])
  })
  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, aiConfigured: !!ai })
  })
  app.post('/api/gemini/ocr', express.raw({ type: 'image/jpeg', limit: '32mb' }), async (request, response) => {
    if (!ai) return response.status(503).json({ error: 'AI OCR is unavailable' })
    if (!Buffer.isBuffer(request.body)) return response.status(400).json({ error: 'Expected JPEG bytes' })
    try {
      const { crop, cropTop } = await prepareCrop(request.body)
      response.json({ ...await recognize(ai, crop), cropTop })
    } catch {
      response.status(502).json({ error: 'Unable to read watermark' })
    }
  })
  app.get('/api/experimental/ocr', (_request, response) => {
    response.json({ apiConfigured: !!ai, gpuConfigured: !!gpu })
  })
  app.post('/api/experimental/ocr', express.raw({ type: 'image/jpeg', limit: '32mb' }), async (request, response) => {
    const mode = request.query.mode ?? 'api'
    if (mode !== 'api' && mode !== 'gpu' && mode !== 'cpu') return response.status(400).json({ error: 'Choose API, GPU or server CPU mode' })
    if (mode !== 'cpu' && !ai && (mode === 'api' || !gpu)) return response.status(503).json({ error: 'No OCR provider configured for this mode' })
    if (!Buffer.isBuffer(request.body)) return response.status(400).json({ error: 'Expected JPEG bytes' })
    let band: Awaited<ReturnType<typeof prepareCrop>>
    try {
      band = await prepareCrop(request.body)
    } catch {
      return response.status(400).json({ error: 'Unable to decode JPEG' })
    }
    const { crop, cropTop } = band
    if (mode === 'cpu') {
      try {
        const clusters = parseClusters({ clusters: await cpu.recognize(crop) })
        return response.json({ clusters, cropTop, provider: 'cpu' })
      } catch (error) {
        if (error instanceof CpuOcrBusy) return response.status(503).json({ error: error.message })
        return response.status(502).json({ error: 'Server CPU OCR failed' })
      }
    }
    let fallback: 'gpu-unconfigured' | 'gpu-failed' | undefined
    if (mode === 'gpu') {
      fallback = 'gpu-unconfigured'
      if (gpu) {
        try {
          const result = await recognizeWithVllm(gpu, crop, prompt, responseSchema)
          return response.json({ ...result, cropTop, provider: 'gpu' })
        } catch {
          fallback = 'gpu-failed'
        }
      }
    }
    if (!ai) return response.status(502).json({ error: 'GPU OCR failed and API fallback is unavailable' })
    try {
      response.json({ ...await recognize(ai, crop), cropTop, provider: 'api', fallback })
    } catch {
      response.status(502).json({ error: 'API OCR failed' })
    }
  })
  return app
}

export async function serveStudio(app: ReturnType<typeof createApp>, port: number) {
  if (process.env.NODE_ENV === 'production') {
    app.get(['/experimental', '/experimental/'], (_request, response) => response.sendFile('index.html', { root: 'dist' }))
    app.use(express.static('dist'))
  } else {
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
    app.use(vite.middlewares)
  }
  const server = app.listen(port, '127.0.0.1', () => console.log('FieldStamp on http://127.0.0.1:' + port))
  server.once('close', () => { void app.locals.closeCpuOcr() })
}

if (process.argv[1]?.endsWith('server/index.ts') || process.argv[1]?.endsWith('server\\index.ts')) {
  await serveStudio(createApp(undefined, undefined, readVllmConfig()), Number(process.env.PORT || 5173))
}
