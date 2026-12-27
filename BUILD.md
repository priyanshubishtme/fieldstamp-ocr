# FieldStamp Batch Studio build prompt

Implement and verify the requested stage in this repository. Reuse the existing app and preserve earlier stages. Write complete files against the contracts below. Do not ask questions, output a plan, or add disclaimers. Make routine implementation decisions from the repository. If a library API is unclear, inspect installed types and source. Isolate uncertainty in a thin typed wrapper with try/catch and `// TODO: verify` naming the exact check. Continue implementing and verify the wrapper before marking its stage complete.

Use React 18, Vite, strict TypeScript, Tailwind, Express and Node 20. Keep jszip, fflate, SheetJS from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, piexifjs, tesseract.js, server-only sharp and the existing Google GenAI SDK. Use TypeScript throughout. Keep the README sentence “EXIF editing creates a derivative re-stamp of the original photo.”

## Application file tree

```text
index.html
src/
  main.tsx
  index.css
  App.tsx
  Studio.tsx
  App.test.tsx
  types.ts
  piexifjs.d.ts
  components/
    UploadStrip.tsx
    Gallery.tsx
    EditorModal.tsx
    Filters.tsx
    LogTerminal.tsx
    StatusBar.tsx
    FlagsTab.tsx
    ExcelTab.tsx
  demo/
    generateBatch.ts
  worker/
    band.ts
    ocr.ts
    ocr.test.ts
    ocr.worker.ts
    ocrResponse.ts
  utils/
    batchQueue.ts
    jpegMeta.ts
    exifMutate.ts
    reconcile.ts
    tokenLocate.ts
    boxExpand.ts
    dedupeExtras.ts
    ocrPreprocess.ts
    xlsxParse.ts
    match.ts
    zipClone.ts
    flagsReport.ts
    heuristicOcr.ts
    paint.ts
    edit.ts
server/
  index.ts
  index.test.ts
```

Every file in `src/utils/` has a colocated `<basename>.test.ts` using `node:test`. Keep the existing package, lockfile, Vite, TypeScript and Tailwind configuration files. Place shared types in `src/types.ts`. Add the regression test first, observe the expected failure, implement the fix, and run `npm test` and `npm run build` before committing the stage. When requested to finish all stages, advance through every stage in the same turn and commit between stages.

## 1. Scaffold

Use a slate-50 workspace, white cards, slate-200 borders, a blue primary action and emerald export action. Use monospace tabular numerals for dates, times and measurements. Keep Workspace, Flags and Excel in the sticky single-line header. Switch the header action from Load Demo Batch to Download ZIP when a batch exists. Use an expandable `#0B1220` Processing log.

## 2. Excel, matching and reconciliation

```ts
type Field = 'date' | 'time' | 'latitude' | 'longitude' | 'accuracy' | 'elevation' | 'note'
type FieldMap = Partial<Record<Field, string>>
type Action = 'missing-in-excel' | 'matched-unchanged' | 'issue-preserved' | 'update'
type ReconcileOptions = { phone?: boolean; unmatched?: boolean; confident?: ReadonlySet<Field> }

function parseSheet(bytes: Uint8Array): Correction[]
function match(path: string, rows: Correction[], context?: Partial<Pick<Correction, 'block' | 'site' | 'activity'>>): Correction | undefined
function reconcile(before: FieldMap, excel: FieldMap, options?: ReconcileOptions): Record<Field, Action>
function changes(actions: Record<Field, Action>, excel: FieldMap): FieldMap
```

Accept XLSX, XLS and CSV. Detect `record_id`, `block_name`, `site_name`, `activity`, `source_filename|filename`, output filename aliases, `new_date`, `new_time`, `latitude`, `longitude`, `acc|accuracy`, `elevation|altitude`, `watermark_note|stamp_note`, `keep_original` and `notes`. Use SheetJS `.w` for formatted values and raw CSV strings. Coerce Excel date serials and fractional times when their display strings need conversion. Accept DD-MM-YYYY, YYYY-MM-DD and AM/PM.

Try full ZIP path, exact filename, stem, proposed output filename, isolated record ID, fuzzy filename and unique Block+Site+Activity in that order. A tie at the first matching tier stays unmatched.

Resolve phone-storage and unmatched photos as issue-preserved. For other photos, blank cells are missing, normalized matches are unchanged, invalid values or unresolved surgical boxes are issue-preserved, and remaining fields update. Normalize by trimming, collapsing whitespace, lowercasing and removing degree signs, quotes and ±. Carry the exact display string in `changes`. Test each action, ambiguous matching and `6.0` versus `6.0000`.

## 3. JPEG and EXIF

```ts
function splitJPEG(bytes: Uint8Array): Segment[]
function joinJPEG(segments: Segment[]): Uint8Array
function replaceExif(original: Uint8Array, exif: string): Uint8Array
function restoreMetadata(original: Uint8Array, encoded: Uint8Array): Uint8Array
function mutateExif(original: Uint8Array, changed: Partial<FieldMap>): { bytes: Uint8Array; updatedTags: string[] }
```

Validate marker boundaries and lengths. Preserve fill bytes and retain the scan tail verbatim for metadata-only changes. Identify Exif APP1 by the full `Exif\0\0` signature. Use piexifjs load/dump with numeric IFD keys. Replace only Exif APP1 and insert after the last APP0. Retain other APP1–APP15 and COM payloads byte-identical. Update GPS coordinates and refs, altitude and ref, positioning error and the three date/time tags only for reconciled fields. Encode coordinates as DMS rationals. Preserve the untouched timestamp component for date-only or time-only changes. Test XMP, ICC, IPTC, COM, signed GPS, unrelated tags and independent timestamp patches.

## 4. OCR preprocessing and geometry

```ts
type Crop = { x: number; y: number }
type CropOrigin = Crop & { fullWidth: number; fullHeight: number }
type OcrBounds = { x0: number; y0: number; x1: number; y1: number }
type FramePixels = { data: Uint8ClampedArray; width: number; height: number }

function preprocess(source: Uint8ClampedArray, width: number, height: number):
  { data: Uint8ClampedArray; width: number; height: number; scale: number; inverted: boolean }
function mapWordBox(bounds: OcrBounds, crop: Crop, scale: number, fullWidth: number, fullHeight: number): Box
function locateValue(words: OcrWord[], field: Field, value: string): Box | undefined
function expandToCard(words: OcrWord[], side: 'left' | 'right', frame?: FramePixels, origin?: CropOrigin): Box
function dedupeExtras(rawText: string, values?: FieldMap): string[]
function heuristicOcr(data: Uint8ClampedArray, width: number, height: number, originY?: number): WatermarkCluster[]
```

Run PSM 6 on the left and right halves of the bottom 45%. Convert to grayscale, stretch the observed range and invert the stretched output only when mean <96 and range >40. Upscale crops narrower than 900px by 2×. Map each OCR edge by adding the crop origin after dividing by scale, then dividing by the corresponding full image dimension. Test both halves, both scales and odd dimensions.

Use OCR words as evidence. Match complete values, exclude labels and units, and return undefined for low confidence, ambiguity or a mixed token whose glyph boundaries cannot be isolated. A recognizable watermark layout can guide search order but must never supply missing text or coordinates. Test `ACC: 5.089 m`, `ACC:5.089m`, duplicate candidates, signed numbers and notes ending in m. Estimate visible card boundaries by scanning outward from OCR bounds for consistent dark bands and a luminance transition. Bound the scan to the crop and use a padded OCR box when the boundary is ambiguous. Test solid, semitransparent, transparent and dark scenes. Deduplicate OCR prefixes while retaining one bare Note line and surviving location lines.

## 5. Worker and AI fallback

```ts
function localOCR(bytes: Uint8Array): Promise<WatermarkCluster[]>
function aiOCR(bytes: Uint8Array, local: WatermarkCluster[], onUsage?: (usage: OcrUsage) => void): Promise<WatermarkCluster[]>
// server
function prepareCrop(bytes: Buffer, height: number): Promise<{ crop: Buffer; cropTop: number }>
function createApp(apiKey?: string): import('express').Express
```

Use a bounded pool of two to four browser workers. Each loads one reusable Tesseract instance on demand and passes an OffscreenCanvas to recognition with `{ blocks: true }`. Report worker errors, fall back to pixel regions if no reliable text is found, and avoid generating values from those regions. Exact requires seven valid fields with confirmed value boxes. Skip AI when all clusters are exact. Limit automated attempts to the smaller of 25 and the number of completed local scans divided by five, rounded down. Count failures. Manual requests share the exact-field guard and have a separate budget. Keep attempts local-first and verify call counts with mocked OCR.

`POST /api/gemini/ocr` accepts a raw JPEG of the lower 45% from the browser worker. Include the oriented full image height H in `X-Photo-Height`. The worker crops from `floor(0.55 * H)` to the bottom and encodes at quality 0.95. Express checks the height and JPEG format before Sharp resizes to 768px wide and encodes at JPEG quality 82. The request body limit is 16 MiB. Use `gemini-2.5-flash-lite`, `store: false`, low image resolution and a JSON response schema through the installed Interactions SDK. Require clusters with `side`, `box_2d` as crop-relative `[top,left,bottom,right]` in 0–1, the seven fields, `locationText`, `rawText`, `backgroundStyle` and `textColor`. Validate the response and map crop coordinates once. AI cluster geometry can guide full redraw or review. Surgical mode still requires independent local token evidence. Keep the key server-side. `GET /api/health` returns exactly `{ ok: boolean, aiConfigured: boolean }`. Test configured and unconfigured health, crop-only outbound payload and low-resolution schema options.

| HTTP status | OCR route result |
| --- | --- |
| 200 | Validated clusters, normalized crop offset and usage when provided |
| 400 | Missing or invalid height, unexpected image format or crop dimensions |
| 413 | Request exceeds the body limit |
| 502 | Provider failed or returned invalid output |
| 503 | Gemini is unconfigured |

## 6. Canvas edit

Dispatch batch renders and editor previews through `renderInWorker`. Keep decoding, canvas operations, EXIF changes and JPEG encoding in the worker. Transfer changed output buffers and reuse the original object on the caller when the worker omits output. The worker also generates the demo.

Default to surgical. Sample background RGB and variance and estimate foreground from the top 18% of contrast pixels. Fill uniform token regions with a matched gradient and textured regions with vertical column interpolation. Clip drawing to the confirmed value box and match baseline, size, color and shadow. Compare pre-encode canvas pixels to prove untouched regions remain identical. Confirm the dedicated stable, block-aligned demo JPEG has the same property after decoding its export.

Full redraw inpaints the primary card and uses final values plus deduplicated extra lines. Preserve blank Excel fields, merge ACC and Elev on one line, and support auto, transparent, semi-transparent, solid and clean-only. Remove duplicates with boundary interpolation, subtle grain and 4px feathering. An explicit clean-only operation is a pixel edit. In the absence of all authorized pixel edits, return the original object by reference, including for phone originals. Test the canvas bypass and metadata round trip.

## 7. Workspace and editor

Wire ZIP and Excel upload, sample template, six-photo demo, cascading Block → Site → Activity filters, double-watermark rule, edit method, status chips and progress. Provide before/after gallery thumbnails, field diffs, single-image downloads, and the Side-by-Side, Split Slider and After Only modal modes. Let the operator drag and resize normalized stamp and removal boxes and review debounced results. Include the field action table, EXIF tag list, Local OCR, AI OCR, phone-original override, duplicate rule, Sync from Excel, field values, label, background, text size and opacity. Add filterable Flags and matched/unmatched Excel panels. Verify these through their normal UI entry points.

## 8. Demo, ZIP and flags

```ts
function generateBatch(): Promise<{ source: Blob; sheet: Uint8Array; clusters: Map<string, WatermarkCluster[]> }>
function cloneZip(source: Blob | Uint8Array, edited: Map<string, Uint8Array>, report?: Uint8Array): Promise<Uint8Array>
function flagsReport(records: PhotoRecord[]): Uint8Array
```

Generate six 1600×1200 JPEGs with a seeded PRNG and seeded EXIF applied to the final stamped JPEG. Cover ACC-only `5.089 → 6.0000`, left-card removal with retained right Note, matching date/time with changed GPS/ACC, double transparent cards with blank ACC/Elev, phone-storage byte pass-through and all-matched byte pass-through.

Use JSZip for small ordinary archives. Above 500 photos or at 512 MiB and larger, use streamed reads with fflate and disk-backed browser storage. Use zip.js for ZIP64 input and streamed export, copying compressed entries where possible. Bound concurrent processing with runBounded and retain input order. Preserve exact nested paths, folders and decompressed bytes for untouched entries. Add `flags-report.xlsx` with Flags Report, Double Watermarks and All Processed, including row identity, flags, rule, phone status, before/after values, edit method, changed/skipped fields, EXIF tags, metadata preservation and OCR engine. Test a six-entry clone, a 2,000-photo streaming fixture, ZIP64 input and report schema. Validate a representative large batch before claiming support at that scale.

After the final stage, report the file list, commit IDs, actual test/build results and any unverified acceptance checks. Put full file contents in a source bundle if they exceed the response limit.
