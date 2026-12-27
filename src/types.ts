export const fields = ['date', 'time', 'latitude', 'longitude', 'accuracy', 'elevation', 'note'] as const
export type Field = typeof fields[number]
export type FieldMap = Partial<Record<Field, string>>
export type Action = 'missing-in-excel' | 'matched-unchanged' | 'issue-preserved' | 'update'
export type Flag = 'DOUBLE_WATERMARK' | 'PHONE_STORAGE' | 'GPS_MISMATCH' | 'OCR_FALLBACK'
export interface Box { x: number; y: number; width: number; height: number }
export interface OcrSymbol { text: string; box: Box; confidence?: number }
export interface OcrWord extends OcrSymbol { symbols?: OcrSymbol[] }
export interface WatermarkCluster {
  side: 'left' | 'right'
  box: Box
  words: OcrWord[]
  values: FieldMap
  localValues?: FieldMap
  localBox?: Box
  exact: boolean
  rawText: string
  locationText?: string
  backgroundStyle?: 'transparent' | 'semi-transparent' | 'solid'
  textColor?: string
}
export interface Correction {
  row: number
  recordId: string
  block: string
  site: string
  activity: string
  filename: string
  outputName: string
  keepOriginal: boolean
  notes: string
  values: FieldMap
}
export type PhotoData = Uint8Array | Blob
export interface PhotoRecord {
  settings: EditSettings
  path: string
  original: PhotoData
  output: PhotoData
  correction?: Correction
  flags: Flag[]
  clusters: WatermarkCluster[]
  before: FieldMap
  after: FieldMap
  actions: Record<Field, Action>
  updatedTags: string[]
  duplicateAction?: Rule
  engine: string
  error?: string
}

export type Rule = 'Remove Left, Keep Right' | 'Keep Left, Remove Right' | 'Edit Left Only'
export type Method = 'surgical' | 'full redraw'
export type Style = 'auto' | 'transparent' | 'semi-transparent' | 'solid' | 'clean-only'
export interface EditSettings {
  method: Method
  rule: Rule
  remove: boolean
  phone: boolean
  label: string
  style: Style
  scale: number
  opacity: number
  values: FieldMap
  stamp?: Box
  duplicate?: Box
}
