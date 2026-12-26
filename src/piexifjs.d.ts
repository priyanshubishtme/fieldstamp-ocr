declare module 'piexifjs' {
  type IFD = Record<number, unknown>
  interface Exif {
    '0th': IFD
    Exif: IFD
    GPS: IFD
    Interop?: IFD
    '1st'?: IFD
    thumbnail?: string | null
  }
  const piexif: {
    load(binary: string): Exif
    dump(exif: Partial<Exif>): string
    insert(exif: string, jpeg: string): string
  }
  export default piexif
}
