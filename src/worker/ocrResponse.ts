import { fields, type WatermarkCluster } from '../types'

const textFields = [...fields, 'locationText', 'rawText', 'textColor'] as const
type Cluster = Record<typeof textFields[number], string> & {
  side: WatermarkCluster['side']
  backgroundStyle: NonNullable<WatermarkCluster['backgroundStyle']>
  box_2d: [number, number, number, number]
}

export function parseClusters(value: unknown): Cluster[] {
  if (!value || typeof value !== 'object' || !('clusters' in value) || !Array.isArray(value.clusters)) {
    throw new Error('Invalid OCR response')
  }
  const sides = new Set<string>()
  return value.clusters.map(item => {
    if (!item || typeof item !== 'object' || (item.side !== 'left' && item.side !== 'right') ||
        sides.has(item.side) || !textFields.every(key => typeof item[key] === 'string') ||
        !['transparent', 'semi-transparent', 'solid'].includes(item.backgroundStyle) ||
        !Array.isArray(item.box_2d) || item.box_2d.length !== 4 ||
        !item.box_2d.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))) {
      throw new Error('Invalid OCR cluster')
    }
    const [top, left, bottom, right] = item.box_2d
    if (!(top >= 0 && left >= 0 && bottom <= 1 && right <= 1 && bottom > top && right > left)) {
      throw new Error('Invalid OCR box')
    }
    sides.add(item.side)
    return item as Cluster
  })
}

export interface OcrUsage {
  inputTokens?: number
  outputTokens?: number
  thoughtTokens?: number
}
