import { fields, type EditSettings, type Field, type PhotoRecord, type WatermarkCluster } from '../types'
import { reconcile, changes, applyChanges, numeric } from './reconcile'
import { locateValue } from './tokenLocate'
import { mutateExif, phoneStorage } from './exifMutate'
import { restoreMetadata } from './jpegMeta'
import { erase, paintCard, paintToken, pixels } from './paint'

export function selected(clusters: WatermarkCluster[], settings: EditSettings) {
  const side = settings.rule === 'Remove Left, Keep Right' ? 'right' : 'left'
  const primary = clusters.find(c => c.side === side) ?? clusters[0]
  const second = clusters.find(c => c !== primary)
  const duplicate = settings.remove && settings.rule !== 'Edit Left Only' ? settings.duplicate ?? second?.box : undefined
  return { primary, duplicate, stamp: settings.stamp ?? primary?.box }
}

export function prepare(input: Pick<PhotoRecord, 'path' | 'original' | 'clusters' | 'correction' | 'engine'>, settings: EditSettings): PhotoRecord {
  const { primary, stamp } = selected(input.clusters, settings)
  const before = primary?.values ?? {}
  const confident = new Set<Field>()
  if (primary && settings.method === 'surgical') {
    for (const field of fields) if (locateValue(primary.words, field, before[field]!)) confident.add(field)
  }
  const actions = reconcile(before, settings.values, {
    phone: settings.phone, unmatched: !input.correction || !stamp, confident: settings.method === 'surgical' ? confident : undefined,
  })
  const changed = changes(actions, settings.values)
  const flags: PhotoRecord['flags'] = []
  if (input.clusters.length > 1) flags.push('DOUBLE_WATERMARK')
  if (settings.phone) flags.push('PHONE_STORAGE')
  if (input.engine === 'Pixel fallback') flags.push('OCR_FALLBACK')
  if (['latitude', 'longitude'].some(key => {
    const field = key as Field
    return before[field] && settings.values[field] && numeric(before[field]!) !== numeric(settings.values[field]!)
  })) flags.push('GPS_MISMATCH')
  return { ...input, settings, before, after: { ...before, ...changed }, actions, flags,
    output: input.original, updatedTags: [], error: !stamp && !settings.phone ? 'No watermark detected' : undefined }
}

export function defaults(input: Pick<PhotoRecord, 'original' | 'path' | 'correction' | 'clusters'>): EditSettings {
  return { method: 'surgical', rule: 'Remove Left, Keep Right', remove: input.clusters.length > 1,
    phone: !!input.correction?.keepOriginal || phoneStorage(input.path, input.original),
    values: input.correction?.values ?? {}, style: 'auto', label: '', scale: 1, opacity: 0.55 }
}

export function paint(ctx: CanvasRenderingContext2D, record: PhotoRecord) {
  const { settings, clusters, after, actions } = record
  const { primary, stamp, duplicate } = selected(clusters, settings)
  if (settings.phone || !record.correction || !stamp) return
  const { width, height } = ctx.canvas
  if (duplicate) {
    const image = ctx.getImageData(0, 0, width, height)
    erase(image, pixels(duplicate, width, height), true)
    ctx.putImageData(image, 0, 0)
  }
  if (settings.method === 'full redraw') {
    paintCard(ctx, pixels(stamp, width, height), after, primary ?? {
      box: stamp, side: 'left', rawText: '', words: [], values: {}, exact: false,
    }, settings)
  } else if (primary) {
    for (const field of fields) {
      if (actions[field] !== 'update') continue
      const box = locateValue(primary.words, field, record.before[field]!)
      if (box) paintToken(ctx, pixels(box, width, height), after[field]!, settings.scale)
    }
  }
}

export async function renderPhoto(input: Pick<PhotoRecord, 'path' | 'original' | 'clusters' | 'correction' | 'engine'>, settings: EditSettings) {
  const record = prepare(input, settings)
  const { duplicate, stamp } = selected(input.clusters, settings)
  const changed = changes(record.actions, settings.values)
  const allowed = !settings.phone && !!record.correction && !!stamp
  const redraw = settings.method === 'full redraw' && !!(settings.label || settings.style === 'clean-only')
  if (!allowed) return record
  const output = await applyChanges(input.original, changed, !!duplicate || redraw, async () => {
    const image = await createImageBitmap(new Blob([input.original.slice()], { type: 'image/jpeg' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    image.close()
    paint(ctx, record)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error('JPEG encoding failed')), 'image/jpeg', 1))
    const encoded = restoreMetadata(input.original, new Uint8Array(await blob.arrayBuffer()))
    const result = mutateExif(encoded, changed)
    record.updatedTags = result.updatedTags
    return result.bytes
  })
  return { ...record, output }
}
