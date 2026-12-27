import { useState } from 'react'
import { LayoutGrid, Flag, Sheet, Download, Layers, LoaderCircle, ShieldCheck, RotateCcw, FileDown, Play } from 'lucide-react'
import type { Correction, EditSettings, PhotoRecord } from './types'
import { Filters, emptySelection, filtered } from './components/Filters'
import { StatusBar, hasStatus, type Status } from './components/StatusBar'
import { Gallery } from './components/Gallery'
import { EditorModal } from './components/EditorModal'
import { FlagsTab } from './components/FlagsTab'
import { ExcelTab } from './components/ExcelTab'
import { UploadStrip } from './components/UploadStrip'
import { LogTerminal } from './components/LogTerminal'

const tabs = { Workspace: LayoutGrid, Flags: Flag, Excel: Sheet }
type Tab = keyof typeof tabs
type Tools = Pick<EditSettings, 'method' | 'rule'>
export const initialTools: Tools = { method: 'surgical', rule: 'Remove Left, Keep Right' }

interface AppProps {
  records?: PhotoRecord[]
  rows?: Correction[]
  progress?: { done: number; total: number; hourly?: number }
  busy?: boolean
  problem?: string
  aiConfigured?: boolean
  aiEnabled?: boolean
  onAiEnabled?: (enabled: boolean) => void
  files?: Partial<Record<'zip' | 'sheet', string>>
  upload?: (kind: 'zip' | 'sheet', file: File) => void
  template?: () => void
  settings?: Tools
  onSettings?: (settings: Tools) => void
  save?: (record: PhotoRecord) => void
  onReset?: () => void
  onLoadDemo?: () => void
  onDownload?: () => void
  log?: readonly string[]
}

function Brand() {
  return <div className="brand">
    <svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <rect width="36" height="36" rx="10" fill="#2563eb"/>
      <path stroke="white" strokeWidth="2.2" strokeLinecap="round" d="M7 13V9Q7 7 9 7H13M23 7H27Q29 7 29 9V13M29 23V27Q29 29 27 29H23M13 29H9Q7 29 7 27V23"/>
      <path fill="white" fillRule="evenodd" d="M18 26S11.6 19.7 11.6 16a6.4 6.4 0 1 1 12.8 0C24.4 19.7 18 26 18 26M18 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5"/>
    </svg>
    <span>FieldStamp</span><small>Batch Studio</small>
  </div>
}

export function App({ records = [], rows = [], progress = { done: 0, total: 0 }, busy, problem, upload, template,
  aiConfigured, aiEnabled, onAiEnabled, onSettings, settings = initialTools, save, onLoadDemo, onDownload, onReset,
  log = [], files = {} }: AppProps) {
  const [selection, setSelection] = useState(emptySelection)
  const [status, setStatus] = useState<Status>('All')
  const [editing, setEditing] = useState<PhotoRecord>()
  const [active, setActive] = useState<Tab>('Workspace')
  const scoped = filtered(records, selection)
  const visible = scoped.filter(record => hasStatus(record, status))
  const edit = (record: PhotoRecord) => { if (!busy) setEditing(record) }
  const loaded = records.length > 0
  const clearFilters = () => { setStatus('All'); setSelection(emptySelection) }
  const demo = () => { clearFilters(); setActive('Workspace'); onLoadDemo?.() }
  const partial = files.zip || files.sheet
  return <>
    <header className="masthead">
      <div className="wrap">
        <Brand />
        <nav aria-label="Studio">
          {(Object.keys(tabs) as Tab[]).map(tab => {
            const Icon = tabs[tab]
            return <button key={tab} aria-current={active === tab ? 'page' : undefined} onClick={() => setActive(tab)}>
              <Icon size={17}/>{tab}
            </button>
          })}
        </nav>
        <button className={'btn ' + (loaded ? 'export' : 'primary')} onClick={loaded ? onDownload : demo} disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin"/> : loaded ? <Download/> : <Layers/>}
          <span>{loaded ? 'Download ZIP' : 'Load Demo Batch'}</span>
        </button>
      </div>
    </header>
    <main className={loaded ? "wrap loaded" : "wrap"}>
      {problem && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}
      <div className="heading">
        <h1>{active === 'Workspace' ? 'Batch workspace' : active === 'Flags' ? 'Review flags' : 'Excel corrections'}</h1>
        <div className="actions">
          {active === 'Workspace' && (aiConfigured ?
            <label className="flex items-center gap-2" title="Up to one Gemini request per five photos, limited to 25 per batch. Applies on import.">
              <input type="checkbox" disabled={busy || loaded} checked={!!aiEnabled} onChange={e => onAiEnabled?.(e.target.checked)}/>
              AI OCR fallback
            </label> : <span className="local"><ShieldCheck size={16}/>Local OCR</span>)}
          {partial && <button disabled={busy} className="link" onClick={() => {clearFilters(); onReset?.()}}><RotateCcw/>New batch</button>}
          {active !== 'Flags' && <button className="link" onClick={template}><FileDown/>Download Sample Template</button>}
        </div>
      </div>
      {active === 'Workspace' && <>
        <UploadStrip files={files} disabled={!!busy} upload={(kind,file) => {clearFilters(); upload?.(kind,file)}} />
        <Filters records={records} selection={selection} onSelect={setSelection} settings={settings}
          onSettings={value => onSettings?.(value)} disabled={!!busy} />
        <StatusBar records={scoped} status={status} onStatus={setStatus} progress={progress} />
        {visible.length ? <Gallery key={status + JSON.stringify(selection)} records={visible} edit={edit} /> :
          <section className="card empty">
            {!loaded && <img src="/survey.svg" alt="" width="250" height="125"/>}
            <h2>{busy ? 'Processing batch…' : loaded ? 'No matching photos' : partial ? 'One more file to go' : 'No photos yet'}</h2>
            <p>{busy ? log.at(-1) : loaded ? 'Try another status or clear your filters.' : partial ?
              'Add the ' + (files.zip ? 'correction sheet' : 'photos ZIP') + ' to start processing.' :
              'Upload a photos ZIP and correction sheet to get started.'}</p>
            {!busy && (loaded ? <button className="btn" onClick={clearFilters}>Clear filters</button> :
              <button className="btn soft" onClick={demo}><Play/>Load Demo Batch (6 Photos)</button>)}
          </section>}
      </>}
      {active === 'Flags' && <FlagsTab records={records} edit={edit} />}
      {active === 'Excel' && <ExcelTab rows={rows} records={records} />}
      <LogTerminal entries={log} />
    </main>
    {editing && <EditorModal record={editing} aiConfigured={!!aiConfigured} close={() => setEditing(undefined)}
      save={record => {save?.(record); setEditing(undefined)}} />}
  </>
}
