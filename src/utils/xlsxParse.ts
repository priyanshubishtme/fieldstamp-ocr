import * as XLSX from 'xlsx'
import { fields, type Correction, type FieldMap } from '../types'
import { parseDate, parseTime } from './reconcile'

const aliases = {
  recordId: ['record_id', 'id'], block: ['block_name', 'block'], site: ['site_name', 'site'],
  activity: ['activity'], filename: ['source_filename', 'filename'], outputName: ['output_filename', 'output_name', 'proposed_output_filename'],
  date: ['new_date', 'date'], time: ['new_time', 'time'], latitude: ['latitude', 'lat'], longitude: ['longitude', 'lng', 'lon'],
  accuracy: ['acc', 'accuracy'], elevation: ['elevation', 'altitude'], note: ['watermark_note', 'stamp_note', 'note'],
  keepOriginal: ['keep_original'], notes: ['notes'],
}

function display(cell: XLSX.CellObject | undefined, key: string, date1904: boolean) {
  if (!cell || cell.v == null) return ''
  const text = cell.w ?? String(cell.v)
  if (key !== 'date' && key !== 'time') return text
  if (key === 'date' ? parseDate(text) : parseTime(text)) return text
  const serial = typeof cell.v === 'number' ? cell.v : /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN
  if (!Number.isFinite(serial) || serial < 0) return text
  if (key === 'time') {
    const seconds = Math.round((serial % 1) * 86400) % 86400
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(n => String(n).padStart(2, '0')).join(':')
  }
  const date = XLSX.SSF.parse_date_code(serial, { date1904 })
  if (!date) return text
  return [date.d, date.m, date.y].map(n => String(n).padStart(2, '0')).join('-')
}

export function parseSheet(bytes: Uint8Array): Correction[] {
  const book = XLSX.read(bytes, { type: 'array', raw: true, cellText: true })
  const sheet = book.Sheets[book.SheetNames[0]]
  if (!sheet?.['!ref']) return []
  const range = XLSX.utils.decode_range(sheet['!ref'])
  const columns = new Map<string, number>()
  const cell = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
  for (let c = range.s.c; c <= range.e.c; c++) {
    const header = String(cell(range.s.r, c)?.v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
    for (const [key, names] of Object.entries(aliases)) {
      if (names.includes(header) && !columns.has(key)) columns.set(key, c)
    }
  }
  if (!columns.size) throw new Error('No recognized correction columns')
  const rows: Correction[] = []
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const read = (key: string) => {
      const c = columns.get(key)
      return c === undefined ? '' : display(cell(r, c), key, !!book.Workbook?.WBProps?.date1904)
    }
    if (![...columns.keys()].some(key => read(key).trim())) continue
    const values: FieldMap = {}
    for (const field of fields) values[field] = read(field)
    rows.push({
      row: r + 1, values, recordId: read('recordId').trim(), filename: read('filename').trim(),
      outputName: read('outputName').trim(), block: read('block').trim(), site: read('site').trim(),
      activity: read('activity').trim(), notes: read('notes'),
      keepOriginal: /^(true|yes|y|1|on|keep)$/i.test(read('keepOriginal').trim()),
    })
  }
  return rows
}
