import { useEffect, useState } from 'react'
import type { Field, PhotoData, PhotoRecord } from '../types'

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
  return <article className="card min-w-0 space-y-3 p-4">
    <div className="flex items-center justify-between gap-2 text-sm">
      <b className="truncate" title={record.path}>{name}</b>
      <span className="shrink-0 text-xs text-slate-500">{record.error ? 'Failed' : record.settings.phone ? 'Phone Original' :
        record.output !== record.original ? 'Edited' : record.correction ? 'Kept Orig' : 'Pending'}</span>
    </div>
    <button onClick={edit} className="grid w-full grid-cols-2 gap-2 text-left text-xs text-slate-500">
      {[before, after].map((url, i) => <span key={i}>
        <img className="mb-1 aspect-[4/3] w-full rounded-md bg-slate-100 object-contain" loading="lazy" src={url || undefined} alt={i ? 'After' : 'Before'} />
        {i ? 'After' : 'Before'}
      </span>)}
    </button>
    {rows.map(([label, keys]) => {
      const updated = keys.some(key => record.actions[key] === 'update')
      const blank = keys.every(key => record.actions[key] === 'missing-in-excel')
      const value = keys.map(key => record.after[key]).filter(Boolean).join(' ')
      return <div key={label} className="grid grid-cols-[64px_1fr_auto] gap-2 text-xs">
        <span className="text-slate-500">{label}</span>
        <span className="measurement truncate" title={value}>{value || '—'}</span>
        <span className={updated ? 'text-primary' : 'text-slate-500'}>{updated ? 'updated' : blank ? 'kept (blank)' : 'unchanged'}</span>
      </div>
    })}
    <div className="flex justify-between border-t border-slate-100 pt-3 text-sm font-medium">
      <button onClick={edit} className="text-primary">Edit &amp; Compare</button>
      <a href={after} download={name}>Download</a>
    </div>
  </article>
}

export function Gallery({ records, edit }: { records: PhotoRecord[]; edit: (record: PhotoRecord) => void }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {records.map(record => <Card key={record.path} record={record} edit={() => edit(record)} />)}
  </div>
}
