# FieldStamp Batch Studio

Use Node 20.19.5 and run `npm ci` followed by `npm run dev`. Open [FieldStamp](http://127.0.0.1:5173). Set `GEMINI_API_KEY` in the server environment to enable AI OCR. Local OCR loads the Tesseract English model on first use.

Upload a ZIP of JPEG originals and an XLSX, XLS or CSV correction sheet in either order. Download Sample Template provides the column headings. Load Demo Batch generates six examples. Download ZIP includes the nested files and `flags-report.xlsx`.

EXIF editing creates a derivative re-stamp of the original photo.

Run `npm test` for the Node tests and `npm run build` for the strict TypeScript check and production build. Set `NODE_ENV=production` and run `npm start` to serve the build.
