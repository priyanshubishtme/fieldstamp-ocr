# FieldStamp Batch Studio

Use Node 20.19.5 and run `npm ci` followed by `npm run dev`. Open [FieldStamp](http://127.0.0.1:5173). After installation, the app serves the OCR worker and English model locally. Upload, Local OCR, manual edits, previews and export work without a Gemini key.

Set `GEMINI_API_KEY` on the server to make paid OCR available. Automatic fallback starts off in every session. When enabled, it attempts at most one request per five scanned photos, with a ceiling of 25 requests per batch. The editor’s paid OCR button requests an individual scan. The processing log reports automatic attempts and provider-reported tokens.

Upload a ZIP of JPEG originals and an XLSX, XLS or CSV correction sheet in either order. Download Sample Template provides the column headings. Load Demo Batch generates six examples. Download ZIP includes the nested files and `flags-report.xlsx`.

EXIF editing creates a derivative re-stamp of the original photo.

Run `npm test` for the Node tests and `npm run build` for the strict TypeScript check and production build. Set `NODE_ENV=production` and run `npm start` to serve the build.

## OCR experiment

Open `/experimental` to upload one JPEG and compare API and GPU OCR. API is selected on load. GPU mode sends the cropped watermark band to the configured vLLM vision model and falls back to the API on a timeout, an upstream error, an invalid response or missing GPU configuration. The result shows which provider answered.

Set `VLLM_BASE_URL` to an OpenAI-compatible base URL ending in `/v1`, and set `VLLM_MODEL` to the model ID served there. `VLLM_API_KEY` is optional. `VLLM_TIMEOUT_MS` defaults to 8000. Set `GEMINI_API_KEY` to enable the real API path and fallback. These settings stay on the server.

Run `npm run dev:ocr-mock` and open [the mock experiment](http://127.0.0.1:5175/experimental) to exercise both modes using fixtures. Start with `OCR_MOCK_GPU_FAIL=1` to exercise fallback. Mock mode supplies both providers locally and ignores real provider credentials.

Server CPU mode runs Tesseract on the server’s cropped band with two reusable workers. It uses the bundled English model. Run `npm run benchmark:ocr-cpu -- 32` for a loopback check with synthetic, two-watermark JPEGs. It measures cold startup, request handling, crop and OCR. The 2,000 photos/hour target is about 1.8 seconds per photo at sustained throughput. Measure real batches separately to include upload, editing and ZIP export.
