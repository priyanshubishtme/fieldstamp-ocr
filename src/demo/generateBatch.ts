import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import piexif from 'piexifjs'
import type { OcrWord, WatermarkCluster } from '../types'
import { mutateExif, readExif } from '../utils/exifMutate'
import { binary, replaceExif } from '../utils/jpegMeta'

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
  if (index > 1) {
    const palette = [
      ['#74b5f8','#ffe7ae','#839fc6','#507cb0','#326292','#194466','#123550'],
      ['#f1a78d','#ffe6c7','#c19298','#936c86','#69577b','#3c4163','#2d3655'],
      ['#69c5d5','#fff4d4','#72a8ae','#4e9493','#347378','#215659','#154747'],
      ['#82b7ef','#fff3b9','#a1bdbc','#7d9f8b','#527966','#395746','#233c36'],
      ['#838bdc','#ffc8a5','#9a89bc','#7474a5','#555986','#333c6d','#252b54'],
    ][index-2]
    const sky = ctx.createLinearGradient(0,0,0,590)
    sky.addColorStop(0,palette[0])
    sky.addColorStop(1,palette[1])
    ctx.fillStyle = sky
    ctx.fillRect(0,0,1600,1200)
    ctx.fillStyle = '#fff3bc'
    ctx.beginPath()
    ctx.arc(index % 2 ? 1140 : 380,230,95,0,Math.PI*2)
    ctx.fill()
    let seed = index * 51
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let layer = 0; layer < 4; layer++) {
      ctx.fillStyle = palette[layer+2]
      ctx.beginPath()
      ctx.moveTo(0,1200)
      const phase = rand()*6
      const ridge = (x:number) => 330+layer*118 + Math.sin(phase+x/187)*74 + Math.cos(phase+x/80)*34 + Math.sin(x/31)*11
      for (let x=0; x<=1600; x+=5) ctx.lineTo(x,ridge(x)+rand()*11)
      ctx.lineTo(1600,1200)
      ctx.fill()
      if (layer < 2) continue
      for (let x=0; x<=1600; x+=6) {
        const h = (layer===3 ? 150 : 55) * rand() + 15
        const y = ridge(x)+18
        ctx.beginPath()
        for (let j=0; j<4; j++) {
          const w = h*(0.09+j*0.035)
          const tip = y-h+j*h*0.22
          ctx.moveTo(x,tip)
          ctx.lineTo(x+w,tip+0.44*h)
          ctx.lineTo(x-w,tip+0.44*h)
        }
        ctx.fill()
      }
    }
    const ground = ctx.createLinearGradient(0,750,0,1200)
    ground.addColorStop(0,palette[5])
    ground.addColorStop(1,palette[6])
    ctx.fillStyle = ground
    ctx.fillRect(0,750,1600,450)
    ctx.fillStyle = palette[3]
    ctx.beginPath()
    ctx.moveTo(800,750)
    ctx.bezierCurveTo(920,810,670,945,712,1200)
    ctx.lineTo(850,1200)
    ctx.bezierCurveTo(730,945,940,810,807,750)
    ctx.fill()
    return
  }
  // Keep the precision fixture low-frequency outside the text to stabilize JPEG round trips.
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
    const seeded = piexif.insert(exif, binary(await jpeg(canvas)))
    const base = Uint8Array.from(seeded, c => c.charCodeAt(0))
    const initial = mutateExif(base, before).bytes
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
    const bytes = replaceExif(encoded, piexif.dump(readExif(initial)))
    zip.file(path, bytes)
    clusters.set(path, cards)
  }
  return { source: await zip.generateAsync({ type: 'blob' }), sheet: sheet(rows), clusters }
}
