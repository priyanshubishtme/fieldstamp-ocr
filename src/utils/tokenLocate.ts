import type { Box, Field, FieldMap, OcrWord } from '../types'
import { bounds } from './boxExpand'
import { norm } from './reconcile'

const labels: Record<Field, RegExp> = {
  date: /\bdate\b/i, time: /\btime\b/i, latitude: /\blat(?:itude)?\b/i,
  longitude: /\b(?:lng|lon|long(?:itude)?)\b/i, accuracy: /\bacc(?:uracy)?\b/i,
  elevation: /\b(?:elev(?:ation)?|altitude)\b/i, note: /\bnote\b/i,
}
const valuePatterns: Record<Field, RegExp> = {
  date: /\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/, time: /\d{1,2}:\d\d(?::\d\d)?(?:\s*[ap]m)?/i,
  latitude: /[-+]?\d+(?:\.\d+)?/, longitude: /[-+]?\d+(?:\.\d+)?/,
  accuracy: /[-+]?\d+(?:\.\d+)?/, elevation: /[-+]?\d+(?:\.\d+)?/, note: /.+/,
}

export function wordLines(words: OcrWord[]) {
  const lines: OcrWord[][] = []
  for (const word of [...words].sort((a, b) => a.box.y - b.box.y)) {
    const center = word.box.y + word.box.height / 2
    const line = lines.find(([first]) => Math.abs(first.box.y + first.box.height / 2 - center) < first.box.height * 0.55)
    if (line) line.push(word)
    else lines.push([word])
  }
  return lines.map(line => line.sort((a, b) => a.box.x - b.box.x))
}

export function extractValues(text: string): FieldMap {
  const values: FieldMap = {}
  for (const line of text.split(/\r?\n/)) {
    for (const field of Object.keys(labels) as Field[]) {
      const label = line.match(labels[field])
      if (!label && field !== 'date' && field !== 'time') continue
      const rest = label ? line.slice(label.index! + label[0].length).replace(/^[\s:=]+/, '') : line
      const candidate = field === 'note' ? rest : rest.split(/\b(?:acc(?:uracy)?|lat(?:itude)?|long(?:itude)?|elev(?:ation)?|note|altitude|gps|time|date)\s*:/i)[0]
      const value = candidate.match(valuePatterns[field])?.[0]
      if (value && !values[field]) values[field] = value.trim()
    }
    const gps = line.match(/\bGPS\s*:?\s*([-+]?\d+\.\d+)\s*°?[, ]+\s*([-+]?\d+\.\d+)/i)
    if (gps) {
      values.latitude ??= gps[1]
      values.longitude ??= gps[2]
    }
  }
  return values
}

export function locateValue(words: OcrWord[], field: Field, value: string): Box | undefined {
  if (!value?.trim()) return
  const hits: { box?: Box; labeled: boolean }[] = []
  const target = field === 'note' ? value.trim() : field === 'time' ? norm(value) : norm(value).replace(/\s*(?:km|ft|m)$/i, '')
  if (!target || /^(?:ACC|Lat|Long|Elev|Note|GPS|km|ft|m|°):?$/i.test(target)) return
  const pattern = new RegExp(target.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi')
  for (const line of wordLines(words)) {
    const text = line.map(word => word.text).join(' ')
    const markers = Object.entries(labels).flatMap(([key, label]) =>
      Array.from(text.matchAll(new RegExp(label.source + '(?=\\s*:)', 'gi')), match => ({ key, start: match.index! })))
      .sort((a, b) => a.start - b.start)
    for (const match of text.matchAll(pattern)) {
      const start = match.index!
      const end = start + match[0].length
      if (field === 'note' && (/\w/.test(text[start - 1] ?? '') || /\w/.test(text[end] ?? ''))) continue
      if (field !== 'note' && (/[\d.+-]/.test(text[start - 1] ?? '') || /[\d.]/.test(text[end] ?? ''))) continue
      if (field !== 'note' && /[a-z]/i.test(text[end] ?? '')) {
        const hasUnit = (field === 'accuracy' || field === 'elevation') && /^(?:km|ft|m)\b/i.test(text.slice(end))
        if (!hasUnit) continue
      }
      if (/\b(?:ACC|Lat|Long|Elev|Note|GPS)\s*:/i.test(match[0])) continue
      const marker = markers.findLast(marker => marker.start < start)
      if (marker && marker.key !== field && !(field === 'time' && marker.key === 'date')) continue
      const boxes: Box[] = []
      let offset = 0
      for (const word of line) {
        const a = Math.max(start - offset, 0)
        const b = Math.min(end - offset, word.text.length)
        if (b > a) {
          const fragment = valueBoxes(word, a, b)
          if (!fragment) { boxes.length = 0; break }
          boxes.push(...fragment)
        }
        offset += word.text.length + 1
      }
      hits.push({ box: boxes.length === 1 ? boxes[0] : boxes.length ? bounds(boxes) : undefined, labeled: marker?.key === field })
    }
  }
  const labeled = hits.filter(hit => hit.labeled)
  const matches = labeled.length ? labeled : hits
  return matches.length === 1 ? matches[0].box : undefined
}

function valueBoxes(word: OcrWord, start: number, end: number): Box[] | undefined {
  const reliable = ({ box, confidence }: OcrWord) => (confidence ?? 100) >= 45 &&
    box.width > 0 && box.height > 0 && [box.x, box.y, box.width, box.height].every(Number.isFinite)
  if (!reliable(word)) return
  const symbols = word.symbols
  const aligned = symbols?.length && symbols.map(symbol => symbol.text).join('') === word.text
  if (start === 0 && end === word.text.length && !aligned) return [word.box]
  if (!aligned || !symbols) return
  let offset = 0
  const boxes: Box[] = []
  for (const symbol of symbols) {
    const next = offset + symbol.text.length
    if (offset < end && next > start) {
      if (offset < start || next > end || !reliable(symbol)) return
      boxes.push(symbol.box)
    }
    offset = next
  }
  return boxes.length ? boxes : undefined
}
