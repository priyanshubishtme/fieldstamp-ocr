# FieldStamp Batch Studio

Use Node 20.19.5 and run `npm ci` followed by `npm run dev`. Open [FieldStamp](http://127.0.0.1:5173). After installation, the app serves the OCR worker and English model locally. Upload, Local OCR, manual edits, previews and export work without a Gemini key.

Set `GEMINI_API_KEY` on the server to make paid OCR available. Automatic fallback starts off in every session. When enabled, it attempts at most one request per five scanned photos, with a ceiling of 25 requests per batch. The editor’s paid OCR button requests an individual scan. The processing log reports automatic attempts and provider-reported tokens.

Upload a ZIP of JPEG originals and an XLSX, XLS or CSV correction sheet in either order. Download Sample Template provides the column headings. Load Demo Batch generates six examples. Download ZIP includes the nested files and `flags-report.xlsx`.

EXIF editing creates a derivative re-stamp of the original photo.

Run `npm test` for the Node tests and `npm run build` for the strict TypeScript check and production build. Set `NODE_ENV=production` and run `npm start` to serve the build.
