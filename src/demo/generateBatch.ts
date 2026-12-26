import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import piexif from 'piexifjs'
import type { FieldMap, OcrWord, WatermarkCluster } from '../types'
import { mutateExif } from '../utils/exifMutate'
import { binary } from '../utils/jpegMeta'

const header = ['record_id', 'block_name', 'site_name', 'activity', 'source_filename', 'new_date', 'new_time',
  'latitude', 'longitude', 'acc', 'elevation', 'watermark_note', 'keep_original', 'notes']

function sheet(rows: string[][]) {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header, ...rows]), 'Corrections')
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))
}

export function template() {
  return sheet([])
}

async function jpeg(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    output => output ? resolve(output) : reject(new Error('Unable to encode demo')), 'image/jpeg', 1))
  return new Uint8Array(await blob.arrayBuffer())
}

function landscape(ctx: CanvasRenderingContext2D, index: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, 880)
  sky.addColorStop(0, '#89bfdc')
  sky.addColorStop(1, '#f5e5c3')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1600, 1200)
  for (let layer = 0; layer < 4; layer++) {
    ctx.fillStyle = ['#91a99a', '#567e69', '#42684f', '#314f3a'][layer]
    ctx.beginPath()
    ctx.moveTo(0, 1200)
    for (let x = 0; x <= 1600; x += 20) {
      ctx.lineTo(x, 420 + layer * 175 + Math.sin(x / 230 + index + layer) * 80 + Math.cos(x / 50 + layer) * 12)
    }
    ctx.lineTo(1600, 1200)
    ctx.fill()
  }
  ctx.fillStyle = '#c6b28a'
  ctx.beginPath()
  ctx.moveTo(815, 750)
  ctx.lineTo(850, 750)
  ctx.lineTo(1020, 1200)
  ctx.lineTo(690, 1200)
  ctx.fill()
}

export async function generateBatch() {
  const zip = new JSZip()
  const rows: string[][] = []
  const clusters = new Map<string, WatermarkCluster[]>()
  let seed = 981
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let index = 1; index <= 6; index++) {
    const name = index === 5 ? 'phone_storage_05.jpg' : 'survey_0' + index + '.jpg'
    const path = 'Survey/' + name
    const before = { date: '12-05-2025', time: '10:30:15', latitude: '18.5204', longitude: '73.8567',
      accuracy: '5.089', elevation: '542.2', note: 'North ridge' }
    const excel = { ...before }
    if (index <= 3) excel.accuracy = '6.0000'
    if (index >= 2 && index <= 5) {
      excel.latitude = '18.5231'
      excel.longitude = '73.8592'
    }
    if (index === 2) excel.elevation = '544.5'
    if (index === 4) { excel.accuracy = ''; excel.elevation = '' }
    rows.push([String(index), index <= 3 ? 'North' : 'South', index % 2 ? 'Ridge' : 'Valley', 'Survey', name,
      excel.date, excel.time, excel.latitude, excel.longitude, excel.accuracy, excel.elevation, excel.note, index === 5 ? 'yes' : '', ''])
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 1200
    const ctx = canvas.getContext('2d')!
    landscape(ctx, index)
    const exif = piexif.dump({ '0th': { 271: 'FieldStamp', 272: 'Survey camera' } })
    const base = piexif.insert(exif, binary(await jpeg(canvas)))
    const initial = mutateExif(Uint8Array.from(base, c => c.charCodeAt(0)), before).bytes
    const image = await createImageBitmap(new Blob([initial.slice()], { type: 'image/jpeg' }))
    ctx.drawImage(image, 0, 0)
    image.close()
    const cards: WatermarkCluster[] = []
    const double = index === 2 || index === 4
    for (const side of double ? ['left', 'right'] as const : ['left'] as const) {
      const x = (side === 'left' ? 32 : 864) + Math.floor(random() * 6) * 8
      const y = 808 + Math.floor(random() * 6) * 8
      const width = 640, height = 320
      const box = { x: x / 1600, y: y / 1200, width: width / 1600, height: height / 1200 }
      const style = index === 4 ? 'transparent' : index === 2 ? 'semi-transparent' : 'solid'
      if (style !== 'transparent') {
        ctx.fillStyle = style === 'solid' ? '#22303c' : 'rgba(8,18,29,0.62)'
        ctx.fillRect(x, y, width, height)
      }
      ctx.font = '32px Arial'
      ctx.fillStyle = 'white'
      ctx.shadowColor = '#0008'
      ctx.shadowOffsetY = 1
      const words: OcrWord[] = []
      const lines = [
        ['Date:', before.date, 'Time:', before.time],
        ['Lat:', before.latitude, '°'], ['Long:', before.longitude, '°'],
        ['ACC:', before.accuracy, 'm', 'Elev:', before.elevation, 'm'], ['Note:', before.note],
      ]
      lines.forEach((line, row) => {
        let cursor = x + 24
        const baseline = y + 54 + row * 56
        for (const text of line) {
          const metrics = ctx.measureText(text)
          ctx.fillText(text, cursor, baseline)
          const aligned = index === 1 && text === before.accuracy
          const left = aligned ? Math.floor(cursor / 8) * 8 : Math.floor(cursor) - 2
          const top = aligned ? baseline - 30 : baseline - 26
          words.push({ text, confidence: 100, box: {
            x: left / 1600, y: top / 1200, width: (aligned ? 96 : Math.ceil(metrics.width) + 4) / 1600,
            height: (aligned ? 40 : 30) / 1200,
          } })
          cursor += metrics.width + 15
        }
      })
      ctx.shadowColor = 'transparent'
      cards.push({ box, side, words, values: before, rawText: lines.map(line => line.join(' ')).join('\n'),
        exact: true, backgroundStyle: style, textColor: '#fff' })
    }
    if (index === 1) {
      // Keep the precision fixture monochrome and align the token with JPEG blocks.
      const frame = ctx.getImageData(0, 0, 1600, 1200)
      for (let i = 0; i < frame.data.length; i += 4) {
        const gray = Math.round(frame.data[i] * 0.3 + frame.data[i + 1] * 0.59 + frame.data[i + 2] * 0.11)
        frame.data.fill(gray, i, i + 3)
      }
      ctx.putImageData(frame, 0, 0)
      let previous: Uint8Array | undefined
      for (let pass = 0; pass < 24; pass++) {
        const current = await jpeg(canvas)
        if (current.length === previous?.length && current.every((v, i) => v === previous![i])) break
        previous = current
        const decoded = await createImageBitmap(new Blob([current.slice()]))
        ctx.drawImage(decoded, 0, 0)
        decoded.close()
      }
    }
    const encoded = await jpeg(canvas)
    const bytes = mutateExif(Uint8Array.from(piexif.insert(piexif.dump(piexif.load(binary(initial))), binary(encoded)), c => c.charCodeAt(0)), before).bytes
    zip.file(path, bytes)
    clusters.set(path, cards)
  }
  return { source: await zip.generateAsync({ type: 'blob' }), sheet: sheet(rows), clusters }
}
