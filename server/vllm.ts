import { parseClusters } from '../src/worker/ocrResponse'

export interface VllmConfig {
  endpoint: URL
  model: string
  apiKey?: string
  timeoutMs: number
}

export function readVllmConfig(env = process.env): VllmConfig | undefined {
  const base = env.VLLM_BASE_URL?.trim()
  const model = env.VLLM_MODEL?.trim()
  if (!base || !model) return
  const endpoint = new URL(base)
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password ||
      endpoint.search || endpoint.hash) throw new Error('Invalid VLLM_BASE_URL')
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/chat/completions'
  const timeoutMs = Number(env.VLLM_TIMEOUT_MS ?? 8000)
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw new Error('Invalid VLLM_TIMEOUT_MS')
  return { endpoint, model, apiKey: env.VLLM_API_KEY?.trim(), timeoutMs }
}

export async function recognizeWithVllm(config: VllmConfig, crop: Buffer, prompt: string, schema: object) {
  const response = await fetch(config.endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(config.timeoutMs),
    headers: {
      'Content-Type': 'application/json',
      ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 768,
      temperature: 0,
      response_format: { type: 'json_schema', json_schema: { name: 'watermark_ocr', schema } },
      messages: [{ role: 'user', content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + crop.toString('base64') } },
      ] }],
    }),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('vLLM OCR failed')
  }
  const result = await response.json()
  const content = result?.choices?.[0]?.message?.content
  if (typeof content !== 'string') throw new Error('Invalid vLLM OCR response')
  return { clusters: parseClusters(JSON.parse(content)) }
}
