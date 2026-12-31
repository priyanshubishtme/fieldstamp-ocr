# FieldStamp · OCR review

Use this edition to read existing watermarks and compare the proposed changes with each original. Keep the originals for verification and label exports as edited copies. For a batch driven by a correction sheet, see [FieldStamp Spreadsheet](https://github.com/priyanshubishtme/fieldstamp-spreadsheet).

**Where to start**

Use a copy of a single photo. Compare the detected text with the original watermark before exporting a corrected copy. Keep a record of the reason for each change and preserve the originals.

Correct GPS, timestamp, accuracy, elevation and note watermarks on batches of field survey JPEGs. Review the changes side by side, then download a ZIP with the original folder structure and an Excel report.

**Local OCR works without an API key.** The app serves the English Tesseract model from the local Express server. Gemini is optional and starts disabled.

## Run locally

Use Node.js 20.19.5 and a browser with Web Workers and OffscreenCanvas. From the repository root, run

```sh
npm ci
npm run dev
```

Open [FieldStamp](http://127.0.0.1:5173/). If you set `PORT`, use the address printed by the server instead. For example, in PowerShell, set `$env:PORT = '5177'` before starting the app to use [port 5177](http://127.0.0.1:5177/).

Select **Load Demo Batch** to try six examples without your own files. With the default settings, four photos change and two stay byte-identical. Select **New batch** to clear the examples.

## Process a survey

1. Use **Download Sample Template** to get the column headers. Enter one row per photo. Use the full path inside the ZIP when different folders contain the same filename.
2. Choose the edit method and double-watermark rule. The default keeps the right watermark and removes the left one when both are detected.
3. Add **Original Photos ZIP** and **Correction Excel Sheet** in either order. Processing starts when both are present. The ZIP can contain nested folders and other files. The app reads the first worksheet of an XLSX or XLS file, or a CSV.
4. Check **Excel** for unmatched rows and **Flags** for double watermarks, phone originals, GPS mismatches and OCR fallback. Use **Pending** to find photos that need attention.
5. Open **Edit & Compare** to inspect the original and output, adjust values or boxes, and review the EXIF tags written. Select **Save** to keep the edit.
6. Select **Download ZIP** to export the batch. Use **Download flags report** in Flags to get the workbook separately.

### Example correction sheet

```csv
source_filename,new_date,new_time,latitude,longitude,acc,elevation,watermark_note,keep_original
North/survey_01.jpg,,,,,6.0000,,,
South/phone_storage_05.jpg,,,,,,,,yes
```

The first row changes only accuracy if the existing token can be located. The second keeps the original file. Blank fields retain the original values. Set the Excel cell format to show all required digits, such as `0.0000` for four decimal places.

| Purpose | Accepted columns and values |
| --- | --- |
| Match a photo | `source_filename` or `filename`, `record_id`, `output_filename`, `output_name` or `proposed_output_filename` |
| Filter or match by location | `block_name`, `site_name`, `activity` |
| Date and time | `new_date` and `new_time` accept Excel serials, fractional times, DD-MM-YYYY, YYYY-MM-DD and 12- or 24-hour times |
| Measurements | `latitude`, `longitude`, `acc` or `accuracy`, `elevation` or `altitude` |
| Visible note | `watermark_note` or `stamp_note`. The separate `notes` column is for spreadsheet comments |
| Preserve a photo | Set `keep_original` to `yes`, `true`, `1`, `on`, `y` or `keep` |

A tie at the first matching rule leaves the photo unmatched. Output filename columns help matching. Export retains the original paths.

### Choosing an edit method

- **Surgical** changes only values with confident local OCR boxes. If a value is uncertain, the app preserves it for review. JPEG re-encoding can affect surrounding pixels on real photos.
- **Full redraw** rebuilds the stamp using the final values and surviving text lines. Review the box position, text and background in the preview before saving. **Clean-only** erases the selected stamp.
- **Keep Original (Phone Storage)** protects flagged photos until you clear it in the editor. Photos with no changes or removal keep their original bytes.

EXIF editing creates a derivative re-stamp of the original photo.

## Optional Gemini OCR

Set `GEMINI_API_KEY` in the server process environment and restart the server. [Health status](http://127.0.0.1:5173/api/health) reports `ok` and `aiConfigured` as booleans. Keep the key out of the browser and repository.

Enable **AI OCR fallback** before importing a batch. The app allows at most one automatic attempt per five local scans, capped at **25 attempts per batch**. Failed attempts count. The editor's **AI OCR** button is a separate manual request. Both paths skip Gemini when every detected watermark has all seven exact local fields.

For an eligible request, a browser worker sends only the bottom 45% of the image to Express. Sharp resizes the crop to 768 pixels wide at JPEG quality 82. Gemini 2.5 Flash-Lite receives a low-resolution image with structured JSON output and `store: false`. The processing log shows automatic attempts and reported token usage. Actual charges depend on usage.

## Export and troubleshooting

The ZIP includes `flags-report.xlsx` with **Flags Report**, **Double Watermarks** and **All Processed** sheets. Unedited entries retain their original contents.

| Symptom | What to check |
| --- | --- |
| Photo remains pending | Check the path and row in Excel, then inspect the local OCR boxes and field actions. |
| AI OCR is unavailable | Check `aiConfigured` and restart Express after setting the server environment variable. Local OCR remains available. |
| ZIP already contains the report | Rename or move the existing root-level `flags-report.xlsx` before import to avoid a collision. |
| Large batch cannot finish | Check available browser storage. Batches over 500 photos or archives of 512 MiB or more use disk-backed browser storage. |

## Development and verification

Run `npm test` for the Node tests and `npm run build` for strict TypeScript and the production build. To serve the build, set `NODE_ENV=production` and run `npm start`.

With the development server running without a key, open the [browser pixel check](http://127.0.0.1:5173/fieldstamp-pixel-check.html). It exercises the worker pipeline, decoded pixels, original byte identity, local Tesseract and ZIP contents. A successful run ends with `PASS`.

See [build and implementation contracts](BUILD.md) and [regression checks](MANUAL_CHANGES.md) for developer details.

## Code reuse

The [MIT license](LICENSE) applies to original source code contributed by Priyanshu Bisht and participating collaborators who authorized this license. This grant excludes third-party code, artwork, media, fonts, model weights, datasets, personal documents and branding. Existing notices and attribution requirements remain in effect.
