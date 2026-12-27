import { useEffect, useRef, useState } from 'react'
import { App } from './App'
import { download } from './components/Gallery'
import { generateBatch, template } from './demo/generateBatch'
import type { Correction, EditSettings, PhotoRecord, WatermarkCluster } from './types'
import { defaults, prepare, renderPhoto } from './utils/edit'
import { flagsReport } from './utils/flagsReport'
import { parseSheet } from './utils/xlsxParse'
import { match } from './utils/match'
import { countPhotos, createPhotoStorage, exportBatch, readPhotos } from './utils/zipClone'
import { batchOCR } from './worker/ocr'

type Tools = Pick<EditSettings, 'method' | 'rule'>

export function Studio() {
  const [source, setSource] = useState<Blob>()
  const [rows, setRows] = useState<Correction[]>([])
  const [records, setRecords] = useState<PhotoRecord[]>([])
  const [log, setLog] = useState<string[]>([])
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [busy, setBusy] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [aiEnabled, setAiEnabled] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal }).then(response => response.json())
      .then(config => { if (!controller.signal.aborted) setAiConfigured(config.aiConfigured === true) })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  const storage = useRef<Awaited<ReturnType<typeof createPhotoStorage>>>()
  useEffect(() => {
    const cleanup = () => { void storage.current?.cleanup() }
    window.addEventListener('pagehide', cleanup)
    return () => window.removeEventListener('pagehide', cleanup)
  }, [])
  const [tools, setTools] = useState<Tools>({ method: 'surgical', rule: 'Remove Left, Keep Right' })
  const write = (line: string) => setLog(previous => [...previous, line])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    try { await task() }
    catch (error) { write(error instanceof Error ? error.message : 'Batch failed') }
    finally { setBusy(false) }
  }

  async function process(file: Blob, sheet: Correction[], demo?: Map<string, WatermarkCluster[]>) {
    const total = await countPhotos(file)
    if (!total) throw new Error('No JPEG photos found')
    await storage.current?.cleanup()
    storage.current = total > 500 ? await createPhotoStorage() : undefined
    const useAi = !demo && aiEnabled && aiConfigured
    const scan = batchOCR(useAi)
    const list: PhotoRecord[] = []
    let attempts = 0, metered = 0, inputTokens = 0, outputTokens = 0, thoughtTokens = 0
    setSource(file)
    setRows(sheet)
    setRecords([])
    setProgress({ done: 0, total })
    write('Processing ' + total + ' photos')
    await readPhotos(file, total, async (path, original) => {
      const correction = match(path, sheet)
      const input = { path, original, correction, clusters: demo?.get(path) ?? [], engine: demo ? 'Demo' : 'Local OCR' }
      let record: PhotoRecord
      try {
        const settings = { ...defaults(input), ...tools }
        if (!demo && correction && !settings.phone) {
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
        }
        record = await renderPhoto(input, settings)
      } catch (error) {
        record = prepare(input, { ...tools, phone: false, remove: false, label: '', scale: 1, opacity: 0.55, style: 'auto', values: {} })
        record.error = error instanceof Error ? error.message : 'Processing failed'
      }
      list.push(storage.current ? await storage.current.save(record) : record)
      setRecords([...list])
      setProgress({ done: list.length, total })
      write(path + ' · ' + (record.error ?? (record.output === original ? 'Kept original' : 'Edited')))
    })
    if (useAi) {
      write('AI OCR: ' + attempts + ' attempts for ' + total + ' photos, usage reported for ' + metered +
        ' (' + inputTokens + ' input, ' + outputTokens + ' output, ' + thoughtTokens + ' thought tokens)')
    }
  }

  function upload(kind: 'zip' | 'sheet', file: File) {
    void run(async () => {
      if (kind === 'zip') {
        if (rows.length) await process(file, rows)
        else { setSource(file); write('Loaded ' + file.name + '. Waiting for correction sheet.') }
      } else {
        const sheet = parseSheet(new Uint8Array(await file.arrayBuffer()))
        if (!sheet.length) throw new Error('No correction rows found')
        if (source) await process(source, sheet)
        else { setRows(sheet); write('Loaded ' + sheet.length + ' rows. Waiting for ZIP.') }
      }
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
        const updated = await renderPhoto(record, settings)
        list.push(storage.current ? await storage.current.save(updated) : updated)
        setProgress({ done: list.length, total: records.length })
      }
      setRecords(list)
      write('Applied ' + next.method + ' · ' + next.rule)
    })
  }

  return <App records={records} rows={rows} progress={progress} busy={busy} log={log}
    aiConfigured={aiConfigured} aiEnabled={aiEnabled} onAiEnabled={setAiEnabled}
    upload={upload} save={save} onSettings={update}
    template={() => download(new Blob([template().slice()]), 'fieldstamp-template.xlsx')}
    onLoadDemo={() => void run(async () => {
      const demo = await generateBatch()
      await process(demo.source, parseSheet(demo.sheet), demo.clusters)
    })}
    onDownload={() => void run(async () => {
      if (!source) return
      const result = await exportBatch(source, records, flagsReport(records))
      download(result instanceof Blob ? result : result.file, 'fieldstamp.zip')
      if (!(result instanceof Blob)) setTimeout(() => void result.cleanup(), 60000)
      write('Exported fieldstamp.zip with flags-report.xlsx')
    })} />
}
