import type { WatermarkCluster } from '../types'

export function heuristicOcr(data: Uint8ClampedArray, width: number, height: number, originY = 0): WatermarkCluster[] {
  const results: WatermarkCluster[] = []
  const top = Math.floor(height * 0.55)
  for (const side of ['left', 'right'] as const) {
    const start = side === 'left' ? 0 : Math.floor(width / 2)
    const end = side === 'left' ? Math.floor(width / 2) : width
    let left = end, right = start, first = height, last = top
    let rows = 0
    for (let y = top; y < height; y++) {
      let count = 0, low = end, high = start
      for (let x = start + 2; x < end; x++) {
        const i = ((y - originY) * width + x) * 4
        const diff = Math.abs(data[i] - data[i - 8]) + Math.abs(data[i + 1] - data[i - 7]) + Math.abs(data[i + 2] - data[i - 6])
        if (diff > 270) { count++; low = Math.min(low, x); high = x }
      }
      if (count < Math.max(3, width * 0.008)) continue
      rows++
      left = Math.min(left, low)
      right = Math.max(right, high)
      first = Math.min(first, y)
      last = y
    }
    if (rows < 3) continue
    const x = Math.max(start, left - 12)
    const y = Math.max(top, first - 12)
    results.push({ side, box: { x: x / width, y: y / height, width: (Math.min(end, right + 12) - x) / width,
      height: (Math.min(height, last + 12) - y) / height }, words: [], values: {}, rawText: '', exact: false })
  }
  return results
}
