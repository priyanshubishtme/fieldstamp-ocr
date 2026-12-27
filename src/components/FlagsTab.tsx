import { useState } from 'react'
import { ChevronRight, Flag as FlagIcon, ShieldCheck, FileDown } from 'lucide-react'
import { hasStatus } from './StatusBar'
import { download } from './Gallery'
import { flagsReport } from '../utils/flagsReport'
import type { Flag, PhotoRecord } from '../types'

const flags: Flag[] = ['DOUBLE_WATERMARK', 'PHONE_STORAGE', 'GPS_MISMATCH', 'OCR_FALLBACK']
export function FlagsTab({ records, edit }: { records: PhotoRecord[]; edit: (record: PhotoRecord) => void }) {
  const [filter, setFilter] = useState('')
  const matches = records.filter(r => filter ? r.flags.some(flag => flag === filter) : r.flags.length || hasStatus(r, 'Pending'))
  return <section className="card p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="select w-64"><FlagIcon/><select aria-label="Flag" className="mt-0" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All flags &amp; pending</option>
        {flags.map(flag => <option key={flag}>{flag}</option>)}
      </select></div>
      {records.length > 0 && <button className="btn" onClick={() => download(new Blob([flagsReport(records).slice()]),'flags-report.xlsx')}>
        <FileDown/>Download flags report
      </button>}
    </div>
    {!matches.length && <div className="grid justify-items-center gap-3 py-16 text-slate-500">
      <ShieldCheck size={32} className="text-emerald-600"/>
      {records.length ? 'No flags to review for this selection.' : 'Load a batch to review flagged photos.'}
    </div>}
    {matches.map(record => <button key={record.path} onClick={() => edit(record)}
      className="flex w-full flex-wrap items-center gap-3 border-t border-slate-200 py-4 text-left hover:bg-slate-50">
      <span className="mr-auto break-all font-medium text-primary">{record.path}</span>
      {record.flags.map(flag => <span key={flag} className="rounded-md bg-amber-50 px-2 py-1 font-mono text-xs text-amber-900">{flag}</span>)}
      {hasStatus(record,'Pending') && <span className="text-xs text-red-700">{record.error || 'Pending review'}</span>}
      <ChevronRight size={16} className="text-slate-400"/>
    </button>)}
  </section>
}
