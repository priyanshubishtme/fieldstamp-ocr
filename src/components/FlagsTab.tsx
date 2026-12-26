import { useState } from 'react'
import type { Flag, PhotoRecord } from '../types'

const flags: Flag[] = ['DOUBLE_WATERMARK', 'PHONE_STORAGE', 'GPS_MISMATCH', 'OCR_FALLBACK']
export function FlagsTab({ records, edit }: { records: PhotoRecord[]; edit: (record: PhotoRecord) => void }) {
  const [filter, setFilter] = useState('')
  const matches = records.filter(r => r.flags.some(flag => !filter || flag === filter))
  return <section className="card p-5">
    <label className="max-w-xs">Flag
      <select value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All</option>
        {flags.map(flag => <option key={flag}>{flag}</option>)}
      </select>
    </label>
    {!matches.length && <p className="mt-4 text-sm text-slate-500">No flags to review.</p>}
    {matches.map(record => <button key={record.path} onClick={() => edit(record)}
      className="mt-4 flex w-full flex-wrap justify-between gap-3 border-t border-slate-200 pt-4 text-sm">
      <span className="text-primary">{record.path}</span>
      <span className="font-mono text-xs">{record.flags.join(' · ')}</span>
    </button>)}
  </section>
}
