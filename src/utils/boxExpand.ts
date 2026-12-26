import type { Box, OcrWord } from '../types'

export function bounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map(b => b.x))
  const y = Math.min(...boxes.map(b => b.y))
  return { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x,
    height: Math.max(...boxes.map(b => b.y + b.height)) - y }
}

export function expandToCard(words: OcrWord[], side: 'left' | 'right'): Box {
  const left = side === 'left' ? 0 : 0.5
  if (!words.length) return { x: left + 0.02, y: 0.72, width: 0.46, height: 0.25 }
  const box = bounds(words.map(word => word.box))
  const padding = Math.max(0.008, Math.min(0.03, words.reduce((sum, word) => sum + word.box.height, 0) / words.length))
  const x = Math.max(left, box.x - padding)
  const y = Math.max(0.55, box.y - padding)
  return { x, y, width: Math.min(left + 0.5, box.x + box.width + padding) - x,
    height: Math.min(1, box.y + box.height + padding) - y }
}
