import JSZip from 'jszip'
import { Unzip, UnzipInflate, Zip, ZipPassThrough } from 'fflate'
import type { PhotoData, PhotoRecord } from '../types'

export const isPhoto = (path: string) => /\.jpe?g$/i.test(path) && !path.startsWith('__MACOSX/')

export async function cloneZip(source: Blob | Uint8Array, edited: Map<string, Uint8Array>, report?: Uint8Array) {
  const zip = await JSZip.loadAsync(source)
  if (report && zip.file('flags-report.xlsx')) throw new Error('ZIP already contains flags-report.xlsx')
  for (const [path, bytes] of edited) {
    if (!zip.file(path)) throw new Error('Missing original entry ' + path)
    zip.file(path, bytes, { createFolders: false })
  }
  if (report) zip.file('flags-report.xlsx', report)
  return zip.generateAsync({ type: 'uint8array', streamFiles: true, compression: 'DEFLATE' })
}

export async function countPhotos(file: Blob) {
  const tail = new DataView(await file.slice(-65557).arrayBuffer())
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) !== 0x06054b50 || i + 22 + tail.getUint16(i + 20, true) !== tail.byteLength) continue
    const size = tail.getUint32(i + 12, true)
    const offset = tail.getUint32(i + 16, true)
    if (size === 0xffffffff || offset === 0xffffffff) return 501
    const dir = new DataView(await file.slice(offset, offset + size).arrayBuffer())
    let count = 0
    for (let cursor = 0; cursor < size;) {
      if (dir.getUint32(cursor, true) !== 0x02014b50) throw new Error('Invalid ZIP directory')
      const length = dir.getUint16(cursor + 28, true)
      const name = new TextDecoder().decode(new Uint8Array(dir.buffer, cursor + 46, length))
      if (isPhoto(name)) count++
      cursor += 46 + length + dir.getUint16(cursor + 30, true) + dir.getUint16(cursor + 32, true)
    }
    return count
  }
  throw new Error('Missing ZIP directory')
}

async function streamEntries(file: Blob, visit: (path: string, bytes: Uint8Array) => Promise<void>, include: (path: string) => boolean) {
  const ready: { path: string; bytes: Uint8Array }[] = []
  const unzip = new Unzip(entry => {
    if (!include(entry.name)) return
    const chunks: Uint8Array[] = []
    entry.ondata = (error, data, final) => {
      if (error) throw error
      chunks.push(data)
      if (final) {
        const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0))
        let offset = 0
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
        ready.push({ path: entry.name, bytes })
        chunks.length = 0
      }
    }
    entry.start()
  })
  unzip.register(UnzipInflate)
  const reader = file.stream().getReader()
  try {
    while (true) {
      const { value, done } = await reader.read()
      unzip.push(value ?? new Uint8Array(), done)
      for (const item of ready) await visit(item.path, item.bytes)
      ready.length = 0
      if (done) break
    }
  } finally { reader.releaseLock() }
}

export async function readPhotos(file: Blob, count: number, visit: (path: string, bytes: Uint8Array) => Promise<void>) {
  if (count > 500) return streamEntries(file, visit, isPhoto)
  const zip = await JSZip.loadAsync(file)
  for (const entry of Object.values(zip.files)) {
    if (isPhoto(entry.name)) await visit(entry.name, await entry.async('uint8array'))
  }
}

export async function streamZip(source: Blob, edited: Map<string, PhotoData>, report: Uint8Array,
  write: (chunk: Uint8Array) => Promise<void>) {
  let pending = Promise.resolve()
  const zip = new Zip((error, data) => {
    if (error) throw error
    pending = pending.then(() => write(data))
  })
  const add = async (path: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(path)
    zip.add(entry)
    entry.push(bytes, true)
    await pending
  }
  await streamEntries(source, async (path, bytes) => {
    if (path === 'flags-report.xlsx') throw new Error('ZIP already contains flags-report.xlsx')
    const replacement = edited.get(path)
    await add(path, replacement instanceof Blob ? new Uint8Array(await replacement.arrayBuffer()) : replacement ?? bytes)
  }, () => true)
  await add('flags-report.xlsx', report)
  zip.end()
  await pending
}

export async function exportBatch(source: Blob, records: PhotoRecord[], report: Uint8Array) {
  const edited = new Map(records.filter(r => r.output !== r.original).map(r => [r.path, r.output]))
  if (records.length <= 500) {
    const replacements = new Map<string, Uint8Array>()
    for (const [path, value] of edited) {
      replacements.set(path, value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : value)
    }
    const bytes = await cloneZip(source, replacements, report)
    return new Blob([bytes.slice()], { type: 'application/zip' })
  }
  const root = await navigator.storage.getDirectory()
  const name = 'fieldstamp-' + crypto.randomUUID() + '.zip'
  const handle = await root.getFileHandle(name, { create: true })
  const writer = await handle.createWritable()
  try {
    await streamZip(source, edited, report, chunk => writer.write(chunk.slice()))
    await writer.close()
    return { file: await handle.getFile(), cleanup: () => root.removeEntry(name) }
  } catch (error) {
    await writer.abort()
    await root.removeEntry(name)
    throw error
  }
}

export async function createPhotoStorage() {
  const root = await navigator.storage.getDirectory()
  const name = 'fieldstamp-photos-' + crypto.randomUUID()
  const folder = await root.getDirectoryHandle(name, { create: true })
  async function persist(data: PhotoData) {
    if (data instanceof Blob) return data
    const handle = await folder.getFileHandle(crypto.randomUUID() + '.jpg', { create: true })
    const writer = await handle.createWritable()
    await writer.write(data.slice())
    await writer.close()
    return handle.getFile()
  }
  return {
    async save(record: PhotoRecord) {
      const original = await persist(record.original)
      const output = record.original === record.output ? original : await persist(record.output)
      return { ...record, original, output }
    },
    cleanup: () => root.removeEntry(name, { recursive: true }),
  }
}
