import express from 'express'
import sharp from 'sharp'
import { GoogleGenAI } from '@google/genai'
import { createServer } from 'vite'
import { fields } from '../src/types'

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

export async function cropForAI(bytes: Buffer) {
  const image = sharp(bytes, { limitInputPixels: 64000000 })
  const { width, height, orientation } = await image.metadata()
  if (!width || !height) throw new Error('Invalid image')
  const rotated = orientation && orientation >= 5
  const w = rotated ? height : width
  const h = rotated ? width : height
  const top = Math.floor(h * 0.55)
  return image.rotate().extract({ left: 0, top, width: w, height: h - top })
    .resize({ width: 768 }).jpeg({ quality: 82 }).toBuffer()
}

async function recognize(ai: GoogleGenAI, crop: Buffer) {
  const options = { model: 'gemini-2.5-flash-lite', store: false, mediaResolution: 'LOW', responseSchema }
  const result = await ai.interactions.create({
    model: options.model, store: options.store, response_format: options.responseSchema,
    response_mime_type: 'application/json',
    input: [
      { type: 'text', text: 'Read only watermark cards. Return one cluster per card. Use empty strings for absent fields. Preserve printed digits and precision. box_2d is [ymin,xmin,ymax,xmax] normalized to 0..1 within this crop. Include all lines in rawText.' },
      { type: 'image', data: crop.toString('base64'), mime_type: 'image/jpeg', resolution: options.mediaResolution === 'LOW' ? 'low' : 'medium' },
    ],
  })
  const output = result.outputs?.findLast(item => item.type === 'text')
  if (output?.type !== 'text' || !output.text) throw new Error('Empty OCR response')
  const parsed = JSON.parse(output.text)
  if (!Array.isArray(parsed.clusters)) throw new Error('Invalid OCR response')
  return parsed
}

export function createApp(apiKey = process.env.GEMINI_API_KEY) {
  const app = express()
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : undefined
  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, aiConfigured: !!ai })
  })
  app.post('/api/gemini/ocr', express.raw({ type: 'image/jpeg', limit: '32mb' }), async (request, response) => {
    if (!ai) return response.status(503).json({ error: 'AI OCR is unavailable' })
    if (!Buffer.isBuffer(request.body)) return response.status(400).json({ error: 'Expected JPEG bytes' })
    try {
      const crop = await cropForAI(request.body)
      response.json(await recognize(ai, crop))
    } catch {
      response.status(502).json({ error: 'Unable to read watermark' })
    }
  })
  return app
}

if (process.argv[1]?.endsWith('server/index.ts') || process.argv[1]?.endsWith('server\\index.ts')) {
  const app = createApp()
  if (process.env.NODE_ENV === 'production') app.use(express.static('dist'))
  else {
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
    app.use(vite.middlewares)
  }
  const port = Number(process.env.PORT || 5173)
  app.listen(port, '127.0.0.1', () => console.log('FieldStamp on http://127.0.0.1:' + port))
}
