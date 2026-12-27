# FieldStamp Batch Studio

Use Node 20.19.5. Run `npm ci` followed by `npm run dev` and open [FieldStamp](http://127.0.0.1:5173). Use a browser with OffscreenCanvas and Web Worker support. Express serves the English Tesseract data locally.

Upload a ZIP of JPEG originals and an XLSX, XLS or CSV correction sheet in either order. Download Sample Template provides the column headings. Load Demo Batch generates six examples. Download ZIP includes the nested files and `flags-report.xlsx`. Allow space in browser storage for large archives.

## Processing

A bounded worker pool handles photo decoding, OCR, stamp rendering, JPEG encoding, EXIF changes and demo generation. Each worker loads Tesseract on demand and reuses it. Surgical mode requires confident local value boxes. Uncertain fields are kept for review. The gallery and editor use the same renderer.

EXIF editing creates a derivative re-stamp of the original photo.

## Optional Gemini OCR

Local processing works without an API key. Set `GEMINI_API_KEY` on the server to enable AI OCR. Automatic fallback defaults to off. When enabled before import, it allows one attempt per five local scans, up to 25 per batch. Manual AI OCR is separate. Both skip the request when every local cluster has seven exact fields.

For AI OCR, the worker sends only the bottom 45% as a JPEG to `POST /api/gemini/ocr`, with the oriented image height in `X-Photo-Height`. Express checks the crop dimensions. Sharp resizes the band to 768 pixels wide at JPEG quality 82. Gemini 2.5 Flash-Lite receives a low-resolution image with structured JSON output and storage disabled. The processing log shows automatic attempts and provider-reported token counts. Actual cost depends on usage.

## Checks

Run `npm test` and `npm run build`. With the development server running without a key, open [the browser fixture](http://127.0.0.1:5173/fieldstamp-pixel-check.html) to verify worker OCR, edits, unchanged originals and ZIP output. Set `NODE_ENV=production` and run `npm start` to serve the build.
