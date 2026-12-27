import type { Box, OcrWord } from '../types'

export function bounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map(b => b.x))
  const y = Math.min(...boxes.map(b => b.y))
  return { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x,
    height: Math.max(...boxes.map(b => b.y + b.height)) - y }
}

// The optional origin lets the worker scan the original crop without pulling a second full frame.
type FramePixels = { data: Uint8ClampedArray; width: number; height: number }
type CropOrigin = { x: number; y: number; fullWidth: number; fullHeight: number }

function darkEdge(
  sample: (across: number, along: number) => number,
  start: number, direction: -1 | 1, limit: number, from: number, to: number,
) {
  const band = 3
  const samples = Math.min(31, Math.floor(to - from))
  if (samples < 8) return
  let edgePeak: number | undefined, strength = 0
  for (let edge = start; direction * (limit - edge) >= band; edge += direction) {
    let consistent = 0
    const differences: number[] = []
    for (let i = 0; i < samples; i++) {
      const along = Math.floor(from + (i + 0.5) * (to - from) / samples)
      let inside = 0, outside = 0
      for (let n = 0; n < band; n++) {
        inside += sample(edge - direction * (n + (direction === 1 ? 1 : 0)), along)
        outside += sample(edge + direction * (n + (direction === -1 ? 1 : 0)), along)
      }
      const delta = (outside - inside) / band
      if (inside / band < 145 && delta >= 14) consistent++
      differences.push(delta)
    }
    differences.sort((a, b) => a - b)
    const median = differences[Math.floor(samples / 2)]
    // A three-pixel window crosses the threshold before it reaches the real edge.
    if (consistent / samples >= 0.78 && median >= 19 && median > strength) {
      edgePeak = edge
      strength = median
    }
    if (edgePeak !== undefined && Math.abs(edgePeak - edge) >= band) break
  }
  return edgePeak
}

export function expandToCard(words: OcrWord[], side: 'left' | 'right', frame?: FramePixels, origin?: CropOrigin): Box {
  const fullWidth = origin?.fullWidth ?? frame?.width
  const split = fullWidth ? Math.floor(fullWidth / 2) / fullWidth : 0.5
  const left = side === 'left' ? 0 : split
  const right = side === 'left' ? split : 1
  if (!words.length) return { x: left + 0.02, y: 0.72, width: right - left - 0.04, height: 0.25 }
  const box = bounds(words.map(word => word.box))
  const padding = Math.max(0.008, Math.min(0.03, words.reduce((sum, word) => sum + word.box.height, 0) / words.length))
  const x = Math.max(left, box.x - padding)
  const y = Math.max(0.55, box.y - padding)
  const fallback = { x, y, width: Math.min(right, box.x + box.width + padding) - x,
    height: Math.min(1, box.y + box.height + padding) - y }
  if (!frame) return fallback
  const { width, height, data } = frame
  const full = origin ?? { x: 0, y: 0, fullWidth: width, fullHeight: height }
  const half = Math.floor(full.fullWidth / 2)
  const minX = Math.max(0, (side === 'left' ? 0 : half) - full.x)
  const maxX = Math.min(width, (side === 'left' ? half : full.fullWidth) - full.x)
  const minY = Math.max(0, Math.ceil(Math.floor(full.fullHeight * 0.55) - full.y))
  const x0 = Math.floor(box.x * full.fullWidth - full.x + 1e-8)
  const y0 = Math.floor(box.y * full.fullHeight - full.y + 1e-8)
  const x1 = Math.ceil((box.x + box.width) * full.fullWidth - full.x - 1e-8)
  const y1 = Math.ceil((box.y + box.height) * full.fullHeight - full.y - 1e-8)
  if (x0 < minX || x1 > maxX || y0 < minY || y1 > height) return fallback
  const luma = (px: number, py: number) => {
    const index = (py * width + px) * 4
    return 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]
  }
  const horizontal = Math.ceil(full.fullWidth * 0.18)
  const vertical = Math.ceil(full.fullHeight * 0.2)
  const l = darkEdge(luma, x0 - 2, -1, Math.max(minX, x0 - horizontal), y0, y1)
  const r = darkEdge(luma, x1 + 2, 1, Math.min(maxX, x1 + horizontal), y0, y1)
  const row = (py: number, px: number) => luma(px, py)
  const t = darkEdge(row, y0 - 2, -1, Math.max(minY, y0 - vertical), x0, x1)
  if (l === undefined || r === undefined || t === undefined) return fallback
  let b = darkEdge(row, y1 + 2, 1, Math.min(height, y1 + vertical), x0, x1)
  if (b === undefined && Math.abs(height + full.y - full.fullHeight) < 1e-8 && height - y1 < vertical) {
    // A bottom-aligned card can end at the image edge without a visible transition.
    const darkToBottom = Array.from({ length: 15 }, (_, i) => {
      const px = Math.floor(x0 + (i + 0.5) * (x1 - x0) / 15)
      return row(height - 1, px) < 145 && Math.abs(row(height - 1, px) - row(y1, px)) < 18
    }).filter(Boolean).length
    if (darkToBottom >= 12) b = height
  }
  if (b === undefined) return fallback
  // Leave a narrow margin for antialiased edges and JPEG ringing.
  const outerX = Math.max(minX, l - 2), outerY = Math.max(minY, t - 2)
  return {
    x: (full.x + outerX) / full.fullWidth,
    y: (full.y + outerY) / full.fullHeight,
    width: (Math.min(maxX, r + 2) - outerX) / full.fullWidth,
    height: (Math.min(height, b + 2) - outerY) / full.fullHeight,
  }
}
