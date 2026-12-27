import { useEffect, useState, type FormEvent } from 'react'
import { parseClusters } from './worker/ocrResponse'

type Mode = 'api' | 'gpu' | 'cpu'
const providerNames = { api: 'API', gpu: 'GPU (vLLM)', cpu: 'Server CPU' }
type Result = { provider: Mode; fallback?: string; clusters: ReturnType<typeof parseClusters>; elapsed: number }

export function ExperimentalOcr() {
  const [mode, setMode] = useState<Mode>('api')
  const [config, setConfig] = useState<{ apiConfigured: boolean; gpuConfigured: boolean }>()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/experimental/ocr', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      setConfig(await response.json())
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not check OCR provider availability.')
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  async function run(event: FormEvent) {
    event.preventDefault()
    if (!file || busy) return
    setBusy(true)
    setError('')
    setResult(undefined)
    const start = performance.now()
    try {
      const response = await fetch('/api/experimental/ocr?mode=' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: file,
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'OCR failed.')
      setResult({ provider: body.provider, fallback: body.fallback, clusters: parseClusters(body),
        elapsed: Math.round(performance.now() - start) })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'OCR failed.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">OCR experiment</h1>
      <a className="text-sm font-semibold text-primary hover:underline" href="/">Back to Batch Studio</a>
    </header>
    <div className="grid gap-5 md:grid-cols-2">
      <form onSubmit={run} className="card space-y-5 p-5">
        <fieldset disabled={busy} className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">OCR mode</legend>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3">
            <input type="radio" name="mode" value="api" checked={mode === 'api'} onChange={() => { setMode('api'); setResult(undefined) }} />
            API <span className="ml-auto text-xs text-slate-500">{config ? (config.apiConfigured ? 'Ready' : 'Unconfigured') : 'Checking'}</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3">
            <input type="radio" name="mode" value="gpu" checked={mode === 'gpu'} onChange={() => { setMode('gpu'); setResult(undefined) }} />
            GPU (vLLM) <span className="ml-auto text-xs text-slate-500">{config ? (config.gpuConfigured ? 'Ready' : 'Unconfigured') : 'Checking'}</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3">
            <input type="radio" name="mode" value="cpu" checked={mode === 'cpu'} onChange={() => { setMode('cpu'); setResult(undefined) }} />
            Server CPU (Tesseract)
          </label>
        </fieldset>
        {mode === 'gpu' && <p className="text-sm text-slate-600">If GPU OCR is unavailable or fails, the request falls back to the API.</p>}
        <label className="space-y-2">JPEG photo
          <input type="file" accept=".jpg,.jpeg,image/jpeg" disabled={busy} className="block w-full text-sm"
            onChange={event => {
              setPreview(undefined)
              setFile(event.target.files?.[0])
              setResult(undefined)
              setError('')
            }} />
        </label>
        <p className="text-sm text-slate-600">The OCR provider receives the bottom 45% of the photo.</p>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={!file || busy}>
          {busy ? 'Reading watermark…' : 'Run OCR'}
        </button>
      </form>
      <section className="card min-w-0 space-y-3 p-5" aria-label="OCR result" aria-live="polite">
        <h2 className="font-semibold">OCR result</h2>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {result && <>
          <p className="text-sm font-medium">{providerNames[result.provider]} · {result.elapsed} ms</p>
          {result.fallback && <p className="text-sm text-slate-600">
            {result.fallback === 'gpu-unconfigured' ? 'GPU is unconfigured. Used the API.' : 'GPU OCR failed. Used the API.'}
          </p>}
          {result.clusters.length ? <pre className="max-h-72 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">
            {JSON.stringify(result.clusters, null, 2)}
          </pre> : <p className="text-sm text-slate-600">No watermark found.</p>}
        </>}
        {preview && <img src={preview} alt="Selected photo" className="max-h-72 w-full rounded-lg object-contain" />}
      </section>
    </div>
  </main>
}
