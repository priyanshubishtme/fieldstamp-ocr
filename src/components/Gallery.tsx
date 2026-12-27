import { Download, Columns2, Layers2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Field, PhotoData, PhotoRecord } from '../types'
import { hasStatus } from './StatusBar'

export function useImage(bytes: PhotoData) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const source = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes.slice()], { type: 'image/jpeg' }))
    setUrl(source)
    return () => URL.revokeObjectURL(source)
  }, [bytes])
  return url
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

const rows: [string, Field[]][] = [
  ['Date/Time', ['date', 'time']], ['GPS', ['latitude', 'longitude']], ['ACC', ['accuracy']], ['Elev', ['elevation']],
]

function Card({ record, edit }: { record: PhotoRecord; edit: () => void }) {
  const before = useImage(record.original)
  const after = useImage(record.output)
  const name = record.path.split('/').pop()!
  const status = record.error ? 'Failed' : record.settings.phone ? 'Phone Original' :
    hasStatus(record, 'Pending') ? 'Pending' : record.output !== record.original ? 'Edited' : 'Kept Orig'
  return <article className="card min-w-0 space-y-3 p-4">
    <div className="flex items-center justify-between gap-2 text-sm">
      <b className="truncate" title={record.path}>{name}</b>
      {record.flags.includes('DOUBLE_WATERMARK') && <Layers2 size={15} aria-label="Double watermark" className="text-amber-600"/>}
      <span className="photo-status" data-status={status} title={record.error}>{status}</span>
    </div>
    <button onClick={edit} className="thumbs" aria-label={"Compare " + name}>
      {[before, after].map((url, i) => <span className="relative" key={i}>
        <img className="aspect-[4/3] w-full rounded-md bg-slate-100 object-contain" loading="lazy" src={url || undefined} alt={i ? 'After' : 'Before'} />
        <small>{i ? 'After' : 'Before'}</small>
      </span>)}
    </button>
    {rows.map(([label, keys]) => {
      const updated = keys.some(key => record.actions[key] === 'update')
      const blank = keys.every(key => record.actions[key] === 'missing-in-excel')
      const previous = keys.map(key => record.before[key]).filter(Boolean).join(' ')
      const next = keys.map(key => record.after[key]).filter(Boolean).join(' ')
      const value = updated ? (previous || '—') + ' → ' + next : next
      return <div key={label} className="grid grid-cols-[64px_1fr_auto] gap-2 text-xs">
        <span className="text-slate-500">{label}</span>
        <span className="measurement min-w-0 break-words" title={value}>{value || '—'}</span>
        <span className={updated ? 'text-primary' : 'text-slate-500'}>{updated ? 'updated' : blank ? 'kept (blank)' : 'unchanged'}</span>
      </div>
    })}
    <div className="flex justify-between border-t border-slate-100 pt-3 text-sm font-medium">
      <button onClick={edit} className="link"><Columns2/>Edit &amp; Compare</button>
      <a href={after} download={name} className="link text-slate-600"><Download/>Download</a>
    </div>
  </article>
}

export function Gallery({ records, edit }: { records: PhotoRecord[]; edit: (record: PhotoRecord) => void }) {
  const [page, setPage] = useState(0)
  const size = 24
  const pages = Math.ceil(records.length / size)
  const visible = Math.min(page, Math.max(0, pages - 1))
  return <>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {records.slice(visible * size, (visible + 1) * size).map(record =>
        <Card key={record.path} record={record} edit={() => edit(record)} />)}
    </div>
    {pages > 1 && <nav aria-label="Gallery pages" className="flex items-center justify-center gap-4 text-sm">
      <button className="card px-3 py-2 disabled:opacity-40" disabled={visible === 0} onClick={() => setPage(visible - 1)}>Previous</button>
      <span>Page {visible + 1} of {pages}</span>
      <button className="card px-3 py-2 disabled:opacity-40" disabled={visible + 1 >= pages} onClick={() => setPage(visible + 1)}>Next</button>
    </nav>}
  </>
}
