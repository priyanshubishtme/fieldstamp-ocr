import type { Correction } from '../types'
import { norm } from './reconcile'

const fullPath = (path: string) => path.trim().replaceAll('\\', '/').toLowerCase()
const basename = (path: string) => path.split(/[\\/]/).pop()!.trim().toLowerCase()
const stem = (path: string) => basename(path).replace(/\.[^.]+$/, '')
const fuzzy = (path: string) => stem(path).replace(/[^a-z0-9]/g, '')
const words = (path: string) => path.toLowerCase().split(/[^a-z0-9]+/)

export function match(path: string, rows: Correction[], context?: Partial<Pick<Correction, 'block' | 'site' | 'activity'>>) {
  const name = basename(path)
  const idParts = words(stem(name)).join(" ")
  const location = words(path.replace(/\.[^.]+$/, ''))
  const rules = [
    (row: Correction) => fullPath(row.filename) === fullPath(path),
    (row: Correction) => basename(row.filename) === name,
    (row: Correction) => stem(row.filename) === stem(name),
    (row: Correction) => basename(row.outputName) === name,
    (row: Correction) => !!row.recordId && (' ' + idParts + ' ').includes(' ' + words(row.recordId).join(' ') + ' '),
    (row: Correction) => !!fuzzy(name) && fuzzy(row.filename) === fuzzy(name),
    (row: Correction) => (['block', 'site', 'activity'] as const).every(key => {
      const value = norm(row[key])
      if (!value) return key === 'activity' && !context?.activity
      if (context) return norm(context[key]) === value
      const parts = words(value).filter(Boolean)
      return parts.length > 0 && parts.every(part => location.includes(part))
    }),
  ]
  for (const rule of rules) {
    const candidates = rows.filter(rule)
    if (candidates.length) return candidates.length === 1 ? candidates[0] : undefined
  }
}
