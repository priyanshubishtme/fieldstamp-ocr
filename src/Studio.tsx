import { useEffect, useRef, useState } from 'react'
import { App, initialTools } from './App'
import { download } from './components/Gallery'
import { hasStatus } from './components/StatusBar'
import { template } from './demo/generateBatch'
import type { Correction, EditSettings, PhotoRecord, WatermarkCluster } from './types'
import { defaults, prepare } from './utils/edit'
import { flagsReport } from './utils/flagsReport'
import { parseSheet } from './utils/xlsxParse'
import { match } from './utils/match'
import { countPhotos, createPhotoStorage, exportBatch, largeArchive, readPhotos } from './utils/zipClone'
import { runBounded } from './utils/batchQueue'
import { batchOCR, browserOcrParallelism, generateDemo, renderInWorker } from './worker/ocr'

type Tools = Pick<EditSettings, 'method' | 'rule'>

export function Studio() {
  const [source, setSource] = useState<Blob>()
  const [rows, setRows] = useState<Correction[]>([])
  const [records, setRecords] = useState<PhotoRecord[]>([])
  const [log, setLog] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number; hourly?: number }>({ done: 0, total: 0 })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const running = useRef(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [aiEnabled, setAiEnabled] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal }).then(response => response.json())
      .then(config => {
        if (controller.signal.aborted) return
        setAiConfigured(config.aiConfigured === true)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  const storage = useRef<Awaited<ReturnType<typeof createPhotoStorage>>>()
  useEffect(() => {
    const cleanup = () => { void storage.current?.cleanup() }
    window.addEventListener('pagehide', cleanup)
    return () => window.removeEventListener('pagehide', cleanup)
  }, [])
  const [tools, setTools] = useState<Tools>(initialTools)
  const [files, setFiles] = useState<Partial<Record<'zip' | 'sheet',string>>>({})
  function reset() {
    void storage.current?.cleanup().catch(() => {})
    storage.current = undefined
    setFiles({})
    setRecords([])
    setSource(undefined)
    setTools(initialTools)
    setRows([])
    setAiEnabled(false)
    setLog([])
    setProblem('')
    setProgress({done:0, total:0})
  }
  const write = (line: string) => setLog(previous => [...previous, line])

  async function run(task: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setProblem('')
    try { await task() }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Batch failed'
      setProblem(message)
      write(message)
    }
    finally { running.current = false; setBusy(false) }
  }

  async function process(file: Blob, sheet: Correction[], demo?: Map<string, WatermarkCluster[]>) {
    const total = await countPhotos(file)
    if (!total) throw new Error('No JPEG photos found')
    const previousStorage = storage.current
    const nextStorage = largeArchive(file, total) ? await createPhotoStorage() : undefined
    const fixture = demo
    const useAi = !fixture && aiEnabled && aiConfigured
    const scan = batchOCR(useAi)
    const parallelism = browserOcrParallelism
    let attempts = 0, metered = 0, inputTokens = 0, outputTokens = 0, thoughtTokens = 0
    let scanned = 0, done = 0, failed = 0, corrected = 0, review = 0
    const started = performance.now()
    let lastUpdate = started
    setProgress({ done: 0, total })
    write('Processing ' + total + ' photos · ' + (fixture ? 'Demo' : 'Local OCR'))
    const work = async ({ path, original }: { path: string; original: Uint8Array }) => {
      const correction = match(path, sheet)
      const input = { path, original, correction, clusters: fixture?.get(path) ?? [], engine: fixture ? 'Demo' : 'Local OCR' }
      let record: PhotoRecord
      try {
        const settings = { ...defaults(input), ...tools }
        if (!fixture && correction && !settings.phone) {
          const { clusters, engine, aiAttempted, usage } = await scan(original)
          Object.assign(input, { clusters, engine })
          settings.remove = clusters.length > 1 && clusters.every(cluster => cluster.words.length && Object.keys(cluster.localValues ?? cluster.values).length)
          if (aiAttempted) attempts++
          if (usage) {
            metered++
            inputTokens += usage.inputTokens ?? 0
            outputTokens += usage.outputTokens ?? 0
            thoughtTokens += usage.thoughtTokens ?? 0
          }
          scanned++
        }
        record = await renderInWorker(input, settings)
      } catch (error) {
        record = prepare(input, { ...tools, phone: false, remove: false, label: '', scale: 1, opacity: 0.55, style: 'auto', values: {} })
        record.error = error instanceof Error ? error.message : 'Processing failed'
      }
      return nextStorage ? nextStorage.save(record) : record
    }
    try {
      const list = await runBounded(submit => readPhotos(file, total, (path, original) => submit({ path, original })), parallelism, work, record => {
        done++
        if (record.error) failed++
        if (record.output !== record.original) corrected++
        if (hasStatus(record, 'Pending')) review++
        const now = performance.now()
        if (done === total || now - lastUpdate >= 250) {
          lastUpdate = now
          setProgress({ done, total, hourly: fixture ? undefined : Math.round((done - failed) * 3600000 / Math.max(1, now - started)) })
        }
      })
      storage.current = nextStorage
      setSource(file)
      setRows(sheet)
      setRecords(list)
    } catch (error) {
      await nextStorage?.cleanup().catch(() => {})
      setProgress({ done: records.length, total: records.length })
      throw error
    }
    await previousStorage?.cleanup().catch(() => {})
    write(done + ' processed · ' + scanned + ' OCR scans · ' + corrected + ' edited · ' + failed + ' failed · ' + review + ' need review')
    if (useAi) {
      write('AI OCR: ' + attempts + ' attempts for ' + total + ' photos, usage reported for ' + metered +
        ' (' + inputTokens + ' input, ' + outputTokens + ' output, ' + thoughtTokens + ' thought tokens)')
    }
  }

  function upload(kind: 'zip' | 'sheet', file: File) {
    void run(async () => {
      const zip = kind === 'zip'
      if (!(zip ? /\.zip$/i : /\.(xlsx?|csv)$/i).test(file.name)) {
        throw new Error(zip ? 'Choose a .zip file containing JPEG photos.' : 'Choose an .xlsx, .xls or .csv sheet.')
      }
      const isDemo = records.some(r => r.engine === 'Demo')
      if (zip) {
        if (!rows.length || isDemo) {
          if (!await countPhotos(file)) throw new Error('No JPEG photos found in this ZIP.')
          if (isDemo) reset()
          setSource(file)
          write('Loaded ' + file.name + '. Waiting for correction sheet.')
        } else await process(file,rows)

      } else {
        const sheet = parseSheet(new Uint8Array(await file.arrayBuffer()))
        if (!sheet.length) throw new Error('No correction rows found')
        if (isDemo) reset()
        if (source && !isDemo) await process(source, sheet)
        else { setRows(sheet); write('Loaded ' + sheet.length + ' rows. Waiting for ZIP.') }
      }
      setFiles(prev => ({...prev,[kind]:file.name}))
    })
  }

  function save(record: PhotoRecord) {
    void run(async () => {
      const saved = storage.current ? await storage.current.save(record) : record
      setRecords(previous => previous.map(item => item.path === record.path ? saved : item))
      write('Saved ' + record.path)
    })
  }

  function update(next: Tools) {
    setTools(next)
    if (!records.length) return
    void run(async () => {
      setProgress({ done: 0, total: records.length })
      const list: PhotoRecord[] = []
      for (const record of records) {
        const settings = { ...record.settings, ...next }
        if (record.settings.rule !== next.rule) {
          settings.stamp = undefined
          settings.duplicate = undefined
        }
        const updated = await renderInWorker(record, settings)
        list.push(storage.current ? await storage.current.save(updated) : updated)
        setProgress({ done: list.length, total: records.length })
      }
      setRecords(list)
      write('Applied ' + next.method + ' · ' + next.rule)
    })
  }

  return <App records={records} rows={rows} progress={progress} busy={busy} log={log} problem={problem}
    aiConfigured={aiConfigured} aiEnabled={aiEnabled} onAiEnabled={setAiEnabled}
    files={files} settings={tools} onReset={reset} upload={upload} save={save} onSettings={update}
    template={() => download(new Blob([template().slice()]), 'fieldstamp-template.xlsx')}
    onLoadDemo={() => void run(async () => {
      write('Preparing six demo photos…')
      const demo = await generateDemo()
      await process(demo.source, parseSheet(demo.sheet), demo.clusters)
      setFiles({zip:'survey-demo.zip',sheet:'corrections-demo.xlsx'})
    })}
    onDownload={() => void run(async () => {
      if (!source) return
      const result = await exportBatch(source, records, flagsReport(records))
      download(result instanceof Blob ? result : result.file, 'fieldstamp.zip')
      if (!(result instanceof Blob)) setTimeout(() => void result.cleanup(), 60000)
      write('Exported fieldstamp.zip with flags-report.xlsx')
    })} />
}
