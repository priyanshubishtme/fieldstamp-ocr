import type { Correction, PhotoRecord } from '../types'

export function ExcelTab({ rows, records }: { rows: Correction[]; records: PhotoRecord[] }) {
  const matched = new Set(records.map(record => record.correction?.row))
  return <div className="grid gap-4 md:grid-cols-2">
    {[true, false].map(found => {
      const list = rows.filter(row => matched.has(row.row) === found)
      return <section key={String(found)} className="card min-w-0 overflow-x-auto p-5">
        <h2 className="mb-4 font-semibold">{found ? 'Matched' : 'Unmatched'} rows <span className="measurement">{list.length}</span></h2>
        <table className="w-full text-left text-sm">
          <thead><tr><th>Row</th><th>Record ID</th><th>Filename</th><th>Block / Site / Activity</th></tr></thead>
          <tbody>{list.map(row => <tr key={row.row}>
            <td className="measurement">{row.row}</td><td>{row.recordId}</td><td>{row.filename}</td>
            <td>{[row.block, row.site, row.activity].filter(Boolean).join(' / ')}</td>
          </tr>)}</tbody>
        </table>
      </section>
    })}
  </div>
}
