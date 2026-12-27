import type { PhotoRecord } from '../types'
import { Images } from 'lucide-react'

export const statuses = ['All', 'Edited', 'Double WM', 'Phone Original', 'Pending'] as const
export type Status = typeof statuses[number]
export function hasStatus(record: PhotoRecord, status: Status) {
  switch (status) {
    case 'All': return true
    case 'Edited': return record.output !== record.original
    case 'Double WM': return record.flags.includes('DOUBLE_WATERMARK')
    case 'Phone Original': return record.settings.phone
    case 'Pending': return !!record.error || !record.correction || Object.values(record.actions).includes('issue-preserved') && !record.settings.phone
  }
}

export function StatusBar({ records, status, onStatus, progress }: {
  records: PhotoRecord[]
  status: Status
  onStatus: (status: Status) => void
  progress: { done: number; total: number; hourly?: number }
}) {
  const count = (key: Status) => records.filter(record => hasStatus(record, key)).length
  const stats = { Total: records.length, Edited: count('Edited'), 'Double WM': count('Double WM'),
    'Kept Orig': records.filter(r => r.output === r.original && !r.error).length, Failed: records.filter(r => r.error).length }
  return <>
    {progress.total > 0 && <section className="card meter">
      <div className="flex flex-wrap gap-2">
        {Object.entries(stats).map(([name, value]) => <span key={name}>{name} <b className="measurement">{value}</b></span>)}
      </div>
      <p className="measurement text-xs" aria-live="polite">{progress.done.toLocaleString()} / {progress.total.toLocaleString()} processed
        {progress.hourly !== undefined && ' · ' + progress.hourly.toLocaleString() + ' photos/hour'}
      </p>
      <progress aria-label="Batch progress" max={progress.total} value={progress.done} />
    </section>}
    <div className="gallery-bar">
      <h2><Images size={20}/> Photo gallery <span>{records.length}</span></h2>
      <nav aria-label="Photo status">
        {statuses.map(key => <button key={key} aria-pressed={status === key} onClick={() => onStatus(key)}>
          {key}{records.length > 0 && <span>{count(key)}</span>}
        </button>)}
      </nav>
    </div>
  </>
}
