import type { PhotoRecord } from '../types'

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
  progress: { done: number; total: number }
}) {
  const count = (key: Status) => records.filter(record => hasStatus(record, key)).length
  const stats = { Total: progress.total, Edited: count('Edited'), 'Double WM': count('Double WM'),
    'Kept Orig': records.filter(r => r.output === r.original && !r.error).length, Failed: records.filter(r => r.error).length }
  return <div className="mt-5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-1">
        {statuses.map(key => <button key={key} aria-pressed={status === key} onClick={() => onStatus(key)}
          className="rounded-md px-3 py-1.5 text-sm text-slate-600 aria-pressed:bg-blue-50 aria-pressed:text-primary">
          {key} <span className="measurement text-xs">{count(key)}</span>
        </button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(stats).map(([name, value]) => <span key={name} className="rounded-md bg-slate-100 px-2 py-1 text-xs">
          {name} <b className="measurement">{value}</b>
        </span>)}
      </div>
    </div>
    <progress aria-label="Batch progress" max={progress.total || 1} value={progress.done} className="block h-1 w-full accent-primary" />
  </div>
}
