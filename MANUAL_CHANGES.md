# FieldStamp manual code changes

Use this checklist when changing the processing pipeline. See [BUILD.md](BUILD.md) for the implementation contracts and [README.md](README.md) for setup and sample input.

| File | Change | Acceptance check |
| --- | --- | --- |
| `src/utils/jpegMeta.ts` | Keep the byte-based parser and APP1 rebuild. Preserve the raw segment slice starting before marker fill bytes, validate truncation, and retain the scan tail. Match all six bytes of the Exif signature. | A GPS-only edit leaves XMP, ICC, IPTC, COM and scan bytes identical. Add a fixture with marker fill bytes and a malformed segment. |
| `src/utils/exifMutate.ts` | Keep numeric piexifjs IFD keys. Convert changed values to rationals only at the EXIF boundary, and keep untouched IFD entries. Apply a date-only or time-only edit to the existing timestamp. | Round-trip negatives, partial timestamps and unrelated tags. An empty change set returns the original byte array. |
| `src/utils/reconcile.ts` | Keep policy in the pure resolver and pass the confidence set from the renderer. Use `.w` as display text through `changes` and compare formatted values without numeric coercion. | Blank, matched, invalid, unmatched and phone outcomes all have assertions. `6.0000` survives through the rendered value. |
| `src/utils/tokenLocate.ts` | Remove the character-width interpolation for mixed OCR words. Thread Tesseract symbol boxes through `OcrWord` when available, and union only symbols participating in the validated value. If an OCR word mixes label, value and unit and symbol boxes are unavailable, return undefined. | Separate and attached ACC fixtures produce a number-only box where supported. Missing, low-confidence and ambiguous geometry remains issue-preserved. |
| `src/utils/ocrPreprocess.ts`, `src/worker/ocr.worker.ts` | Extract the existing viewport math into `mapWordBox`. Use the actual crop origin and scale, and retain grayscale, conditional inversion, contrast stretch and 2× resizing. Pass the original grayscale or RGBA frame to card detection. | Test left/right crops, odd widths, different scales, dark-on-light, light-on-dark and flat samples. |
| `src/utils/boxExpand.ts` | Replace padding-only boundary detection with a bounded luminance scan. Compute robust luminance estimates along each edge, and accept a dark band only when it has a consistent transition to the surrounding scene. Use the current padded bounds if no stable boundary is found. | Semi-transparent card bounds include the whole visible border. Transparent cards and dark scenes stay close to the text instead of expanding to the entire half. |
| `src/utils/dedupeExtras.ts` | Normalize leading punctuation and whitespace for comparison, retain the useful display line, and deduplicate OCR variants. Suppress a Note line only when the rebuilt stamp emits its Note value. | Bare Note and its bullet variants collapse to one. Location text survives. A rebuilt Note appears once. |
| `src/demo/generateBatch.ts` | Keep the six deterministic cases and write seeded EXIF to the final JPEG as well as the pre-stamp fixture. Keep the block-aligned photo for the decoded-pixel regression. | Photos 5 and 6 are byte-identical. Photo 1 changes only its ACC box. Photo 2 retains the Note and has no visible duplicate border. |
| `server/index.ts`, `src/worker/ocr.ts` | Crop inside the browser worker in `src/worker/band.ts`. Reject invalid crop dimensions before contacting Gemini. Use the mock provider to inspect the outbound image, schema and request flags. Validate all response fields before merging and leave surgical geometry tied to local evidence. | No API call for exact local OCR. At most 20 automatic attempts for 100 photos. Health exposes only the two booleans. |
| `src/utils/zipClone.ts`, `src/Studio.tsx` | Keep JSZip for small batches and streamed fflate with disk-backed records above 500 photos or at 512 MiB and larger. Use zip.js for ZIP64 and streaming export. Reject ambiguous archive paths and handle a preexisting report filename explicitly. Verify archive entry counts, payload bytes and peak memory on a representative input. | Folders, binary files and untouched JPEGs match byte-for-byte at their original paths. Replacements appear only at the selected paths. |
| `src/utils/flagsReport.ts` | Keep the three-sheet schema. Derive before/after display values, action counts, written EXIF tags and duplicate status from the completed records. Add a populated fixture. | Report rows agree with actual output for the edited, blank-cell, duplicate, skipped and phone-storage cases. |

## OCR geometry

Compute normalized x and y as `(cropOrigin + processedEdge / scale) / fullDimension`. Width and height are the differences between the normalized edges. Keep the source photo frame as the common coordinate space for overlays, OCR and rendering.

Confidence needs two separate answers. A value can be plausible enough to show in the inspector while its geometry is too uncertain to paint. When geometry is uncertain, keep the original surgical field and offer the existing box editor and explicit full redraw. Use the same distinction for AI results and pixel-only fallback.

## Budget verification

The automatic attempt ceiling for one batch is `min(25, floor(completedLocalScans / 5))`. Unmatched and protected photos skip local scanning. Exact results do not trigger Gemini. Failed attempts still consume the allowance. Manual requests are separate.

| Completed local scans in one batch | Maximum automatic attempts |
| ---: | ---: |
| 4 | 0 |
| 5 | 1 |
| 100 | 20 |
| 125 | 25 |
| 6,500 | 25 |

For a budget of ₹100 across 6,500 photos, the average allowance is roughly ₹0.0154 per input photo. When splitting the work into batches, sum each batch’s ceiling and account for manual requests separately. Use actual provider usage and applicable rates to calculate cost. The mock checks verify the payload and request limits without measuring billing.

## Browser regression

Run `npm run dev` without an API key and open `/fieldstamp-pixel-check.html` on the server it prints. Confirm `PASS` after the following checks.

- The block-aligned first photo has changes inside the accuracy box and zero changes outside it.
- The second photo retains its Note and has a maximum channel jump of 10 or less across the erased box boundary.
- Photos 5 and 6 retain their original byte references.
- Exported entries match the processed bytes and include the report.
- The real local Tesseract worker locates the original `5.089` token independently of the seeded boxes.
