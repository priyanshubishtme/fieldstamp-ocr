import * as XLSX from 'xlsx'
import { fields, type PhotoRecord } from '../types'

const names = ['Date', 'Time', 'Lat', 'Lng', 'ACC', 'Elevation', 'Note']
const header = ['Record ID', 'Block', 'Site', 'Activity', 'Original Filename', 'Output ZIP Path', 'Flags', 'Double WM Action', 'Phone Storage',
  ...names.flatMap(name => ['Before ' + name, 'After ' + name]), 'Edit Method', 'Fields Updated', 'Fields Unchanged/Skipped',
  'EXIF Fields Updated', 'Original Metadata Preserved', 'OCR Engine']

export function flagsReport(records: PhotoRecord[]): Uint8Array {
  const book = XLSX.utils.book_new()
  const groups = [
    ['Flags Report', records.filter(r => r.flags.length || r.error)],
    ['Double Watermarks', records.filter(r => r.flags.includes('DOUBLE_WATERMARK'))],
    ['All Processed', records],
  ] as const
  for (const [name, group] of groups) {
    const rows = group.map(record => {
      const { correction, path, flags, settings, before, after, actions, updatedTags } = record
      return [correction?.recordId, correction?.block, correction?.site, correction?.activity, path.split('/').pop(), path,
        [...flags, record.error].filter(Boolean).join(', '),
        flags.includes('DOUBLE_WATERMARK') && settings.remove && !settings.phone && record.output !== record.original ? settings.rule : '',
        settings.phone ? 'Yes' : 'No', ...fields.flatMap(key => [before[key], after[key]]), settings.method,
        fields.filter(key => actions[key] === 'update').join(', '),
        fields.filter(key => actions[key] !== 'update').map(key => key + ' (' + actions[key] + ')').join(', '),
        updatedTags.join(', '), 'Yes', record.engine]
    })
    const sheet = XLSX.utils.aoa_to_sheet([header, ...rows])
    sheet['!cols'] = header.map(h => ({ wch: Math.max(18, h.length + 2) }))
    sheet['!autofilter'] = { ref: sheet['!ref']! }
    XLSX.utils.book_append_sheet(book, sheet, name)
  }
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))
}
