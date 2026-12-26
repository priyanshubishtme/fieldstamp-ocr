export const fields = ['date', 'time', 'latitude', 'longitude', 'accuracy', 'elevation', 'note'] as const
export type Field = typeof fields[number]
export type FieldMap = Partial<Record<Field, string>>
export type Action = 'missing-in-excel' | 'matched-unchanged' | 'issue-preserved' | 'update'
export type Flag = 'DOUBLE_WATERMARK' | 'PHONE_STORAGE' | 'GPS_MISMATCH' | 'OCR_FALLBACK'
export interface Box { x: number; y: number; width: number; height: number }
export interface OcrWord { text: string; box: Box; confidence?: number }
export interface WatermarkCluster {
  side: 'left' | 'right'
  box: Box
  words: OcrWord[]
  values: FieldMap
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
export interface PhotoRecord {
  path: string
  original: Uint8Array
  output: Uint8Array
  correction?: Correction
  flags: Flag[]
  clusters: WatermarkCluster[]
  before: FieldMap
  after: FieldMap
  actions: Record<Field, Action>
  updatedTags: string[]
  engine: string
  error?: string
}
