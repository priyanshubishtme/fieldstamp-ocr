import { CircleCheck, CircleHelp } from 'lucide-react'
import type { Correction, PhotoRecord } from '../types'

export function ExcelTab({ rows, records }: { rows: Correction[]; records: PhotoRecord[] }) {
  const matched = new Map(records.map(record => [record.correction?.row,record.path]))
  return <div className="grid gap-4 lg:grid-cols-2">
    {[true, false].map(found => {
      const list = rows.filter(row => matched.has(row.row) === found)
      return <section key={String(found)} className="card min-w-0 p-5">
        <h2 className="mb-4 flex items-center gap-2 text-base">
          {found ? <CircleCheck size={18} className="text-emerald-600"/> : <CircleHelp size={18} className="text-amber-600"/>}
          {found ? 'Matched' : 'Unmatched'} rows <span className="measurement text-slate-500">{list.length}</span>
        </h2>
        <div className="overflow-auto">
          <table className="w-full text-left">
            <thead><tr><th>Row</th><th>Record ID</th><th>Filename</th><th>Block / Site / Activity</th></tr></thead>
            <tbody>{list.map(row => <tr key={row.row}>
              <td className="measurement">{row.row}</td><td>{row.recordId || '—'}</td>
              <td className="break-all" title={matched.get(row.row)}>{row.filename || row.outputName || matched.get(row.row) || '—'}</td>
              <td>{[row.block, row.site, row.activity].filter(Boolean).join(' / ') || '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!list.length && <p className="py-12 text-center text-sm text-slate-500">{!rows.length ? 'No correction sheet loaded.' :
          found ? 'No photos matched yet.' : 'All rows matched.'}</p>}
      </section>
    })}
  </div>
}
