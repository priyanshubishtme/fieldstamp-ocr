import { fields, type EditSettings, type Field, type PhotoData, type PhotoRecord, type WatermarkCluster } from '../types'
import { reconcile, changes, applyChanges, numeric, norm } from './reconcile'
import { extractValues, locateValue } from './tokenLocate'
import { mutateExif, phoneStorage, readExif } from './exifMutate'
import { restoreMetadata } from './jpegMeta'
import { erasePatch, paintCard, paintToken, pixels } from './paint'

export function selected(clusters: WatermarkCluster[], settings: EditSettings) {
  const side = settings.rule === 'Remove Left, Keep Right' ? 'right' : 'left'
  const primary = clusters.find(c => c.side === side) ?? clusters[0]
  const second = clusters.find(c => c !== primary)
  const box = (cluster: WatermarkCluster | undefined) => settings.method === 'surgical' ?
    cluster?.localBox ?? cluster?.box : cluster?.box
  const duplicate = settings.remove && settings.rule !== 'Edit Left Only' ? settings.duplicate ?? box(second) : undefined
  return { primary, duplicate, stamp: settings.stamp ?? box(primary) }
}

export function prepare(input: Pick<PhotoRecord, 'path' | 'original' | 'clusters' | 'correction' | 'engine'>, settings: EditSettings): PhotoRecord {
  const { primary, stamp } = selected(input.clusters, settings)
  const needsReview = input.engine === 'AI OCR' && settings.method === 'full redraw' && !settings.phone && !!input.correction && !settings.stamp &&
    input.clusters.some(cluster => {
      const reported = extractValues(cluster.rawText)
      return !Object.keys(cluster.values).length || !cluster.rawText.trim() ||
        fields.some(field => reported[field] && norm(reported[field]) !== norm(cluster.values[field]))
    })
  const before = settings.method === 'surgical' ? { ...primary?.values, ...primary?.localValues } : primary?.values ?? {}
  const confident = new Set<Field>()
  if (primary && settings.method === 'surgical') {
    const local = primary.localValues ?? before
    for (const field of fields) {
      if (norm(local[field]) === norm(before[field]) && locateValue(primary.words, field, local[field]!)) confident.add(field)
    }
  }
  const actions = reconcile(before, settings.values, {
    phone: settings.phone, unmatched: !input.correction || !stamp || needsReview, confident: settings.method === 'surgical' ? confident : undefined,
  })
  const changed = changes(actions, settings.values)
  const flags: PhotoRecord['flags'] = []
  if (input.clusters.length > 1) flags.push('DOUBLE_WATERMARK')
  if (settings.phone) flags.push('PHONE_STORAGE')
  if (input.engine === 'Pixel fallback') flags.push('OCR_FALLBACK')
  if (['latitude', 'longitude'].some(key => {
    const field = key as Field
    const a = numeric(before[field] ?? ''), b = numeric(settings.values[field] ?? '')
    return Number.isFinite(a) && Number.isFinite(b) && a !== b
  })) flags.push('GPS_MISMATCH')
  return { ...input, settings, before, after: { ...before, ...changed }, actions, flags,
    output: input.original, updatedTags: [], duplicateAction: undefined,
    error: needsReview ? 'AI OCR values need review' : !stamp && !settings.phone && input.correction ? 'No watermark detected' : undefined }
}

export function defaults(input: Pick<PhotoRecord, 'path' | 'correction' | 'clusters'> & { original: Uint8Array }): EditSettings {
  return { method: 'surgical', rule: 'Remove Left, Keep Right', remove: input.clusters.length > 1,
    phone: !!input.correction?.keepOriginal || phoneStorage(input.path, input.original),
    values: input.correction?.values ?? {}, style: 'auto', label: '', scale: 1, opacity: 0.55 }
}

export function paint(ctx: CanvasRenderingContext2D, record: PhotoRecord) {
  const { settings, clusters, after, actions } = record
  const { primary, stamp, duplicate } = selected(clusters, settings)
  if (settings.phone || !record.correction || !stamp) return
  const { width, height } = ctx.canvas
  if (duplicate) erasePatch(ctx, pixels(duplicate, width, height))
  if (settings.method === 'full redraw') {
    if (settings.style !== 'clean-only' && !fields.some(field => actions[field] === 'update')) return
    if (primary && settings.stamp) {
      erasePatch(ctx, pixels(primary.box, width, height))
    }
    paintCard(ctx, pixels(stamp, width, height), after, primary ?? {
      box: stamp, side: 'left', rawText: '', words: [], values: {}, exact: false,
    }, settings)
  } else if (primary) {
    for (const field of fields) {
      if (actions[field] !== 'update') continue
      const box = locateValue(primary.words, field, (primary.localValues ?? record.before)[field]!)
      if (box) paintToken(ctx, pixels(box, width, height), after[field]!, settings.scale)
    }
  }
}

export async function photoBytes(photo: PhotoData) {
  return photo instanceof Blob ? new Uint8Array(await photo.arrayBuffer()) : photo
}

// Undo the browser's orientation before restoring the original EXIF orientation tag.
function originalOrientation(canvas: HTMLCanvasElement, orientation: number) {
  const { width: w, height: h } = canvas
  const transforms: Record<number, [number, number, number, number, number, number]> = {
    2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h],
    5: [0, 1, 1, 0, 0, 0], 6: [0, -1, 1, 0, 0, w], 7: [0, -1, -1, 0, h, w], 8: [0, 1, -1, 0, h, 0],
  }
  if (!transforms[orientation]) return canvas
  const result = document.createElement('canvas')
  result.width = orientation >= 5 ? h : w
  result.height = orientation >= 5 ? w : h
  const ctx = result.getContext('2d')!
  ctx.setTransform(...transforms[orientation])
  ctx.drawImage(canvas, 0, 0)
  return result
}

export async function renderPhoto(input: Pick<PhotoRecord, 'path' | 'original' | 'clusters' | 'correction' | 'engine'>, settings: EditSettings) {
  const record = prepare(input, settings)
  const { duplicate, stamp } = selected(input.clusters, settings)
  const changed = changes(record.actions, settings.values)
  const allowed = !settings.phone && !!record.correction && !!stamp && !record.error
  const redraw = settings.method === 'full redraw' && settings.style === 'clean-only'
  if (!allowed || (!duplicate && !redraw && !Object.keys(changed).length)) return record
  const original = await photoBytes(input.original)
  const output = await applyChanges(original, changed, !!duplicate || redraw, async () => {
    const image = await createImageBitmap(new Blob([original.slice()], { type: 'image/jpeg' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    image.close()
    paint(ctx, record)
    const oriented = originalOrientation(canvas, Number(readExif(original)['0th'][274]))
    const blob = await new Promise<Blob>((resolve, reject) => oriented.toBlob(
      result => result ? resolve(result) : reject(new Error('JPEG encoding failed')), 'image/jpeg', 1))
    const encoded = restoreMetadata(original, new Uint8Array(await blob.arrayBuffer()))
    const result = mutateExif(encoded, changed)
    record.updatedTags = result.updatedTags
    return result.bytes
  })
  return { ...record, output: output === original ? input.original : output,
    duplicateAction: duplicate && output !== original ? settings.rule : undefined }
}
