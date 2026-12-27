import JSZip from 'jszip'
import { Unzip, UnzipInflate } from 'fflate'
import type { PhotoData, PhotoRecord } from '../types'

export const isPhoto = (path: string) => /\.jpe?g$/i.test(path) && !path.startsWith('__MACOSX/')
export const largeArchive = (file: Blob, photos: number) => photos > 500 || file.size >= 512 * 1024 * 1024

export async function cloneZip(source: Blob | Uint8Array, edited: Map<string, Uint8Array>, report?: Uint8Array) {
  const { paths } = await archivePaths(source instanceof Blob ? source : new Blob([source.slice()]))
  if (report) checkReportPath(paths)
  const zip = await JSZip.loadAsync(source instanceof Blob ? await source.arrayBuffer() : source)
  for (const path of paths) if (!zip.files[path]) throw new Error('Unsupported ZIP filename encoding')
  for (const [path, bytes] of edited) {
    if (!zip.file(path)) throw new Error('Missing original entry ' + path)
    zip.file(path, bytes, { createFolders: false, compression: 'STORE' })
  }
  if (report) zip.file('flags-report.xlsx', report, { compression: 'STORE' })
  return zip.generateAsync({ type: 'uint8array', streamFiles: true, compression: 'DEFLATE' })
}

function checkReportPath(paths: Iterable<string>) {
  for (const path of paths) {
    if (/^flags-report\.xlsx(?:\/|$)/i.test(path)) throw new Error('ZIP already contains flags-report.xlsx')
  }
}

async function archivePaths(file: Blob) {
  const tail = new DataView(await file.slice(-65557).arrayBuffer())
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) !== 0x06054b50 || i + 22 + tail.getUint16(i + 20, true) !== tail.byteLength) continue
    let size = tail.getUint32(i + 12, true)
    let offset = tail.getUint32(i + 16, true)
    let entries = tail.getUint16(i + 10, true)
    const disk = tail.getUint16(i + 4, true), directoryDisk = tail.getUint16(i + 6, true)
    const zip64 = size === 0xffffffff || offset === 0xffffffff || entries === 0xffff || disk === 0xffff || directoryDisk === 0xffff
    if ((disk && disk !== 0xffff) || (directoryDisk && directoryDisk !== 0xffff)) throw new Error('Split ZIP archives are unsupported')
    if (zip64) {
      const eocd = file.size - tail.byteLength + i
      const locator = new DataView(await file.slice(Math.max(0, eocd - 20), eocd).arrayBuffer())
      if (locator.byteLength !== 20 || locator.getUint32(0, true) !== 0x07064b50 ||
          locator.getUint32(4, true) !== 0 || locator.getUint32(16, true) !== 1) throw new Error('Invalid ZIP64 locator')
      const start = Number(locator.getBigUint64(8, true))
      const end = new DataView(await file.slice(start, start + 56).arrayBuffer())
      if (end.byteLength !== 56 || end.getUint32(0, true) !== 0x06064b50) throw new Error('Invalid ZIP64 directory')
      if (end.getUint32(16, true) || end.getUint32(20, true) || end.getBigUint64(24, true) !== end.getBigUint64(32, true)) {
        throw new Error('Split ZIP archives are unsupported')
      }
      entries = Number(end.getBigUint64(32, true))
      size = Number(end.getBigUint64(40, true))
      offset = Number(end.getBigUint64(48, true))
    }
    if (![size, offset, entries].every(Number.isSafeInteger) || offset + size > file.size) throw new Error('Invalid ZIP directory')
    const dir = new DataView(await file.slice(offset, offset + size).arrayBuffer())
    const paths = new Set<string>()
    const canonical = new Map<string, boolean>()
    const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    for (let cursor = 0; cursor < size;) {
      if (cursor + 46 > size || dir.getUint32(cursor, true) !== 0x02014b50) throw new Error('Invalid ZIP directory')
      const length = dir.getUint16(cursor + 28, true)
      const next = cursor + 46 + length + dir.getUint16(cursor + 30, true) + dir.getUint16(cursor + 32, true)
      if (next > size) throw new Error('Invalid ZIP entry length')
      const path = decode.decode(new Uint8Array(dir.buffer, cursor + 46, length))
      const folder = path.endsWith('/')
      const parts = path.replace(/\/$/, '').split('/')
      const key = parts.join('/').normalize('NFC').toLowerCase()
      if (/[\\:\x00-\x1f]/.test(path) || parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part)) ||
          canonical.has(key)) throw new Error('Ambiguous ZIP path: ' + path)
      paths.add(path)
      canonical.set(key, folder)
      cursor = next
    }
    for (const key of canonical.keys()) {
      for (let slash = key.lastIndexOf('/'); slash >= 0; slash = key.lastIndexOf('/', slash - 1)) {
        if (canonical.get(key.slice(0, slash)) === false) throw new Error('ZIP directory conflicts with a file: ' + key)
      }
    }
    if (paths.size !== entries) throw new Error('ZIP entry count mismatch')
    return { paths, zip64 }
  }
  throw new Error('Missing ZIP directory')
}

export async function countPhotos(file: Blob) {
  return [...(await archivePaths(file)).paths].filter(isPhoto).length
}

async function streamEntries(file: Blob, paths: Set<string>,
  visit: (path: string, bytes: Uint8Array) => Promise<void>, include: (path: string) => boolean) {
  const ready: { path: string; bytes: Uint8Array }[] = []
  const unzip = new Unzip(entry => {
    if (!paths.delete(entry.name)) throw new Error('ZIP local entry disagrees with directory: ' + entry.name)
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
  const chunkSize = 64 * 1024
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const end = Math.min(file.size, offset + chunkSize)
    unzip.push(new Uint8Array(await file.slice(offset, end).arrayBuffer()), end === file.size)
    for (const item of ready) await visit(item.path, item.bytes)
    ready.length = 0
  }
  if (paths.size) throw new Error('Missing ZIP local entries')
}

export async function readPhotos(file: Blob, count: number, visit: (path: string, bytes: Uint8Array) => Promise<void>) {
  const { paths, zip64 } = await archivePaths(file)
  if (zip64 || file.size >= 0xffffffff) {
    const { BlobReader, Uint8ArrayWriter, ZipReader } = await import('@zip.js/zip.js')
    const zip = new ZipReader(new BlobReader(file))
    try {
      for await (const entry of zip.getEntriesGenerator()) {
        if (!paths.delete(entry.filename)) throw new Error('ZIP entry disagrees with directory')
        if (!entry.directory && isPhoto(entry.filename)) {
          await visit(entry.filename, await entry.getData(new Uint8ArrayWriter(), { checkCrc32: true }))
        }
      }
      if (paths.size) throw new Error('Missing ZIP entries')
    } finally { await zip.close() }
    return
  }
  if (largeArchive(file, count)) return streamEntries(file, paths, visit, isPhoto)
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  for (const path of paths) {
    const entry = zip.files[path]
    if (!entry) throw new Error('Unsupported ZIP filename encoding')
    if (isPhoto(path)) await visit(path, await entry.async('uint8array'))
  }
}

export async function streamZip(source: Blob, edited: Map<string, PhotoData>, report: Uint8Array,
  write: (chunk: Uint8Array) => Promise<void>) {
  const { paths } = await archivePaths(source)
  checkReportPath(paths)
  for (const path of edited.keys()) if (!paths.has(path) || path.endsWith('/')) throw new Error('Missing original entry ' + path)
  const { BlobReader, Uint8ArrayReader, ZipWriter } = await import('@zip.js/zip.js')
  const zip = new ZipWriter(new WritableStream<Uint8Array>({ write }), { level: 0, useWebWorkers: false })
  await zip.appendZip(new BlobReader(source), {
    filter: entry => {
      if (!paths.delete(entry.filename)) throw new Error('ZIP entry disagrees with directory')
      return !edited.has(entry.filename)
    },
  })
  if (paths.size) throw new Error('Missing ZIP entries')
  for (const [path, replacement] of edited) {
    await zip.add(path, replacement instanceof Blob ? new BlobReader(replacement) : new Uint8ArrayReader(replacement))
  }
  await zip.add('flags-report.xlsx', new Uint8ArrayReader(report))
  await zip.close()
}

export async function exportBatch(source: Blob, records: PhotoRecord[], report: Uint8Array) {
  const edited = new Map(records.filter(r => r.output !== r.original).map(r => [r.path, r.output]))
  if (!largeArchive(source, records.length)) {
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
