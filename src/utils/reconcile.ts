import { fields, type Action, type Field, type FieldMap } from '../types'

export function norm(value = '') {
  return value.replace(/[°'"±]/g, '').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function parseDate(input: string) {
  const parts = input.trim().match(/^(\d{1,4})[-/:](\d{1,2})[-/:](\d{1,4})$/)
  if (!parts) return
  const [, a, m, b] = parts
  const [y, d] = a.length === 4 ? [a, b] : [b, a]
  if (y.length !== 4 || d.length > 2) return
  const date = new Date(Date.UTC(+y, +m - 1, +d))
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return
  return [y, m.padStart(2, '0'), d.padStart(2, '0')].join(':')
}

export function parseTime(input: string) {
  const parts = input.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (!parts) return
  const [, h, m, s = '00', period] = parts
  if (+m > 59 || +s > 59 || (period ? +h < 1 || +h > 12 : +h > 23)) return
  const hour = period ? +h % 12 + (period.toLowerCase() === 'pm' ? 12 : 0) : +h
  return [String(hour).padStart(2, '0'), m, s].join(':')
}

export function numeric(input: string) {
  const value = norm(input).replace(/\s*(?:km|ft|m)$/i, '')
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : NaN
}

export function valid(field: Field, value: string) {
  if (field === 'note') return true
  if (field === 'date') return !!parseDate(value)
  if (field === 'time') return !!parseTime(value)
  const n = numeric(value)
  return Number.isFinite(n) && (field !== 'accuracy' || n >= 0)
    && (field !== 'latitude' || Math.abs(n) <= 90)
    && (field !== 'longitude' || Math.abs(n) <= 180)
}

export function reconcile(before: FieldMap, excel: FieldMap, options: {
  phone?: boolean
  unmatched?: boolean
  confident?: ReadonlySet<Field>
} = {}): Record<Field, Action> {
  const actions = {} as Record<Field, Action>
  for (const field of fields) {
    const value = excel[field]
    if (options.phone || options.unmatched) actions[field] = 'issue-preserved'
    else if (!value?.trim()) actions[field] = 'missing-in-excel'
    else if (norm(value) === norm(before[field])) actions[field] = 'matched-unchanged'
    else if (!valid(field, value) || (options.confident && !options.confident.has(field))) {
      actions[field] = 'issue-preserved'
    } else actions[field] = 'update'
  }
  return actions
}

export function changes(actions: Record<Field, Action>, excel: FieldMap): FieldMap {
  const changed: FieldMap = {}
  for (const field of fields) if (actions[field] === 'update') changed[field] = excel[field]
  return changed
}

export function applyChanges<T>(original: Uint8Array, changed: FieldMap, duplicate: boolean, render: () => T) {
  return duplicate || Object.keys(changed).length ? render() : original
}
