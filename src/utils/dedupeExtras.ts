import type { FieldMap } from '../types'
import { norm } from './reconcile'

export function dedupeExtras(rawText: string, values: FieldMap = {}) {
  const seen = new Set<string>()
  const lines: string[] = []
  for (const raw of rawText.split(/\r?\n/)) {
    const line = raw.replace(/^[\s·•–—|*/_-]+/, '').trim()
    const key = norm(line).replace(/\s*:\s*/g, ':').replace(/:$/, '')
    if (!key || seen.has(key) || !/[\p{L}\d]/u.test(key)) continue
    if (/^(?:date|time|gps|lat(?:itude)?|lon|lng|long(?:itude)?|acc(?:uracy)?|elev(?:ation)?|altitude)\b/i.test(key)) continue
    if (values.note?.trim() && /^note(?::|\s|$)/i.test(key)) continue
    if (Object.values(values).some(value => value && norm(value) === key)) continue
    if (/^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(key)) continue
    seen.add(key)
    lines.push(line)
  }
  return lines
}
