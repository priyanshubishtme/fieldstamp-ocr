import { useState } from 'react'
import type { Correction, EditSettings, PhotoRecord } from './types'
import { Filters, emptySelection, filtered } from './components/Filters'
import { StatusBar, hasStatus, type Status } from './components/StatusBar'
import { Gallery } from './components/Gallery'
import { EditorModal } from './components/EditorModal'
import { FlagsTab } from './components/FlagsTab'
import { ExcelTab } from './components/ExcelTab'
import { UploadStrip } from './components/UploadStrip'
import { LogTerminal } from './components/LogTerminal'
import { maxAutomaticAiAttempts } from './worker/ocr'

const tabs = ['Workspace', 'Flags', 'Excel'] as const
type Tab = typeof tabs[number]

interface AppProps {
  records?: PhotoRecord[]
  rows?: Correction[]
  progress?: { done: number; total: number }
  busy?: boolean
  aiConfigured?: boolean
  aiEnabled?: boolean
  onAiEnabled?: (enabled: boolean) => void
  upload?: (kind: 'zip' | 'sheet', file: File) => void
  template?: () => void
  onSettings?: (settings: Pick<EditSettings, 'method' | 'rule'>) => void
  save?: (record: PhotoRecord) => void
  hasBatch?: boolean
  onLoadDemo?: () => void
  onDownload?: () => void
  log?: readonly string[]
}

export function App({ records = [], rows = [], progress = { done: 0, total: 0 }, busy, upload, template,
  aiConfigured = false, aiEnabled = false, onAiEnabled,
  onSettings, save, hasBatch = records.length > 0, onLoadDemo, onDownload, log = [] }: AppProps) {
  const [selection, setSelection] = useState(emptySelection)
  const [status, setStatus] = useState<Status>('All')
  const [editing, setEditing] = useState<PhotoRecord>()
  const [settings, setSettings] = useState<Pick<EditSettings, 'method' | 'rule'>>({ method: 'surgical', rule: 'Remove Left, Keep Right' })
  const visible = filtered(records, selection).filter(record => hasStatus(record, status))
  const edit = (record: PhotoRecord) => { if (!busy) setEditing(record) }
  const [active, setActive] = useState<Tab>('Workspace')
  const action = hasBatch ? onDownload : onLoadDemo

  return (
    <>
      <header className="sticky top-0 z-10 overflow-x-auto border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 w-max min-w-full items-center gap-6 whitespace-nowrap px-4 sm:px-6">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="rounded-lg bg-primary p-2 text-white" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6" />
                <circle cx="12" cy="12" r="4" />
              </svg>
            </span>
            FieldStamp <span className="font-medium text-slate-500">Batch Studio</span>
          </div>
          <nav aria-label="Studio" className="flex h-full gap-2">
            {tabs.map(tab => (
              <button
                key={tab}
                aria-current={active === tab ? 'page' : undefined}
                onClick={() => setActive(tab)}
                className="border-b-2 border-transparent px-3 text-sm font-medium text-slate-600 hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
              >
                {tab}
              </button>
            ))}
          </nav>
          <a href="/experimental" className="text-sm font-medium text-primary hover:underline">OCR experiment</a>
          <button
            className={`ml-auto rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed ${hasBatch ? 'bg-export' : 'bg-primary'}`}
            onClick={action}
            disabled={!action || busy}
          >
            {hasBatch ? 'Download ZIP' : 'Load Demo Batch'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        {active === 'Workspace' && <>
          <UploadStrip disabled={!!busy || !upload} upload={upload ?? (() => {})} template={template ?? (() => {})}
            demo={onLoadDemo ?? (() => {})} />
          <section className="card p-4">
            <Filters records={records} selection={selection} onSelect={setSelection} settings={settings}
              onSettings={value => { setSettings(value); onSettings?.(value) }} disabled={!!busy} />
            {aiConfigured && <label className="mt-4 flex items-center gap-2">
              <input type="checkbox" checked={aiEnabled} disabled={busy} onChange={event => onAiEnabled?.(event.target.checked)}
                aria-describedby="ai-fallback-limit" />
              Paid AI fallback
              <span id="ai-fallback-limit" className="text-xs font-normal text-slate-500">
                Up to 1 in 5 photos, maximum {maxAutomaticAiAttempts} requests per batch
              </span>
            </label>}
            <StatusBar records={records} status={status} onStatus={setStatus} progress={progress} />
          </section>
          <Gallery records={visible} edit={edit} />
        </>}
        {active === 'Flags' && <FlagsTab records={records} edit={edit} />}
        {active === 'Excel' && <ExcelTab rows={rows} records={records} />}
        <LogTerminal entries={log} />
      </main>
      {editing && <EditorModal record={editing} aiConfigured={aiConfigured} close={() => setEditing(undefined)} save={record => {
        save?.(record)
        setEditing(undefined)
      }} />}
    </>
  )
}
