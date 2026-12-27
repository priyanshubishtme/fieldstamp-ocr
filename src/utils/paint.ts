import type { Box, EditSettings, FieldMap, WatermarkCluster } from '../types'
import { dedupeExtras } from './dedupeExtras'

type RGB = [number, number, number]
type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>

export function pixels(box: Box, width: number, height: number) {
  const x = Math.max(0, Math.round(box.x * width))
  const y = Math.max(0, Math.round(box.y * height))
  return { x, y, width: Math.min(width - x, Math.round((box.x + box.width) * width) - x),
    height: Math.min(height - y, Math.round((box.y + box.height) * height) - y) }
}

function rgb(image: Pixels, x: number, y: number): RGB {
  const index = (Math.min(image.height - 1, Math.max(0, y)) * image.width + Math.min(image.width - 1, Math.max(0, x))) * 4
  return [image.data[index], image.data[index + 1], image.data[index + 2]]
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t]
}

function average(colors: RGB[]): RGB {
  const sum: RGB = [0, 0, 0]
  for (const color of colors) for (let i = 0; i < 3; i++) sum[i] += color[i] / colors.length
  return sum
}

export function sample(image: Pixels, box: Box, stride = 1) {
  const { x, y, width, height } = box
  const upper: RGB[] = [], lower: RGB[] = []
  for (let i = x; i < x + width; i++) {
    upper.push(rgb(image, i, y - 1))
    lower.push(rgb(image, i, y + height))
  }
  const top = average(upper), bottom = average(lower)
  const background = mix(top, bottom, 0.5)
  const distance = (c: RGB) => c.reduce((sum, v, i) => sum + (v - background[i]) ** 2, 0)
  const variance = [...upper, ...lower].reduce((sum, c) => sum + distance(c), 0) / Math.max(1, width * 6)
  const colors: { color: RGB; contrast: number }[] = []
  for (let j = y; j < y + height; j += stride) for (let i = x; i < x + width; i += stride) {
    const color = rgb(image, i, j)
    colors.push({ color, contrast: distance(color) })
  }
  colors.sort((a, b) => b.contrast - a.contrast)
  const foreground = average(colors.slice(0, Math.ceil(colors.length * 0.18)).map(pixel => pixel.color))
  return { top, bottom, background, foreground, variance }
}

export function erase(image: Pixels, box: Box, duplicate: boolean, colors?: ReturnType<typeof sample>) {
  const { x, y, width, height } = box
  const top = Array.from({ length: width }, (_, i) => rgb(image, x + i, y - 1))
  const bottom = Array.from({ length: width }, (_, i) => rgb(image, x + i, y + height))
  const left = Array.from({ length: height }, (_, j) => rgb(image, x - 1, y + j))
  const right = Array.from({ length: height }, (_, j) => rgb(image, x + width, y + j))
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const u = (i + 1) / (width + 1), v = (j + 1) / (height + 1)
    let color = colors && colors.variance < 90 ? mix(colors.top, colors.bottom, v) : mix(top[i], bottom[i], v)
    if (duplicate) {
      const dx = Math.min(i + 1, width - i), dy = Math.min(j + 1, height - j)
      color = mix(color, mix(left[j], right[j], u), dy / (dx + dy))
      const feather = Math.min(1, dx / 4, dy / 4)
      const edge = dx < dy ? (u < 0.5 ? left[j] : right[j]) : (v < 0.5 ? top[i] : bottom[i])
      color = mix(edge, color, feather)
      const grain = feather * (Math.sin((i * 19 + j * 137) * 12.9898) * 1.4)
      color = color.map(channel => channel + grain) as RGB
    }
    image.data.set(color, ((y + j) * image.width + x + i) * 4)
  }
}

const css = (rgb: RGB) => 'rgb(' + rgb.map(Math.round).join(',') + ')'

function readPatch(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, box: Box) {
  const x = Math.max(0, box.x - 1), y = Math.max(0, box.y - 1)
  const right = Math.min(ctx.canvas.width, box.x + box.width + 1)
  const bottom = Math.min(ctx.canvas.height, box.y + box.height + 1)
  const image = ctx.getImageData(x, y, right - x, bottom - y)
  const local = { ...box, x: box.x - x, y: box.y - y }
  return { image, local, write: () => ctx.putImageData(image, x, y, local.x, local.y, local.width, local.height) }
}

export function erasePatch(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, box: Box) {
  if (box.width < 1 || box.height < 1) return
  const patch = readPatch(ctx, box)
  erase(patch.image, patch.local, true)
  patch.write()
}

export function paintToken(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, box: Box, value: string, scale: number) {
  if (box.width < 1 || box.height < 1) return
  const patch = readPatch(ctx, box)
  const colors = sample(patch.image, patch.local)
  erase(patch.image, patch.local, false, colors)
  patch.write()
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.width, box.height)
  ctx.clip()
  ctx.fillStyle = css(colors.foreground)
  ctx.font = Math.max(1, box.height * 1.18 * scale) + 'px Arial'
  const metrics = ctx.measureText(value)
  const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent
  const baseline = box.y + (box.height - height) / 2 + metrics.actualBoundingBoxAscent
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowOffsetY = 1
  ctx.shadowBlur = 1
  ctx.fillText(value, box.x, baseline, box.width)
  ctx.restore()
}

export function stampLines(values: FieldMap, rawText: string, label: string) {
  const extra = dedupeExtras(rawText, values).filter(line => line !== label)
  const measurement = (value: string | undefined) => value && (/(?:km|ft|m)\s*$/i.test(value) ? value : value + ' m')
  return [
    label, ...extra, [values.date, values.time].filter(Boolean).join(' '),
    values.latitude && 'Lat: ' + values.latitude, values.longitude && 'Long: ' + values.longitude,
    [values.accuracy && 'ACC: ' + measurement(values.accuracy), values.elevation && 'Elev: ' + measurement(values.elevation)].filter(Boolean).join('   '),
    values.note && 'Note: ' + values.note,
  ].filter((line): line is string => !!line)
}

export function paintCard(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, box: Box, values: FieldMap, cluster: WatermarkCluster, settings: EditSettings) {
  if (box.width < 1 || box.height < 1) return
  const patch = readPatch(ctx, box)
  const colors = sample(patch.image, patch.local, Math.max(1, Math.ceil(Math.sqrt(box.width * box.height / 12000))))
  erase(patch.image, patch.local, true)
  patch.write()
  if (settings.style === 'clean-only') return
  const style = settings.style === 'auto' ? cluster.backgroundStyle ?? (colors.variance < 90 ? 'semi-transparent' : 'transparent') : settings.style
  ctx.save()
  if (style !== 'transparent') {
    ctx.fillStyle = style === 'solid' ? css(colors.background) : '#0b1220'
    ctx.globalAlpha = style === 'solid' ? 1 : settings.opacity
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.globalAlpha = 1
  }
  const rawText = [cluster.rawText, cluster.locationText].filter(Boolean).join('\n')
  const lines = stampLines(values, rawText, settings.label)
  const step = box.height / (lines.length + 0.6)
  ctx.font = Math.min(step * 0.86, step * 0.72 * settings.scale) + 'px Arial'
  ctx.fillStyle = cluster.textColor || css(colors.foreground)
  ctx.shadowColor = '#0009'
  ctx.shadowBlur = 2
  ctx.shadowOffsetY = 1
  lines.forEach((line, index) => ctx.fillText(line, box.x + box.width * 0.04, box.y + step * (index + 1), box.width * 0.92))
  ctx.restore()
}
