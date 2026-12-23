# PPTX compatibility checklist — RC1 candidate

Validated on 2026-12-23. This is a compatibility smoke checklist, **not** a PowerPoint/WPS certification or human teacher approval. Evidence filenames below are in the delivered RC1 evidence archive, not runtime dependencies.

## Actually checked

| Check | Result | Evidence / scope |
| --- | --- | --- |
| Native text/table PPTX, ZIP/XML readability | Pass | `pptx-export.test.mjs`, `day2.test.mjs`, `benchmark.test.mjs`; real slide XML inspected, no screenshot-only deck |
| Failed/unverified/pending content excluded | Pass | Module tests; both pack interception reports/decks; no cache/client override of answer/approval gates |
| Controlled Test Case entire-deck export prohibition | Pass | `controlled.test.mjs`; HTTP and low-level export reject, including after answer repair |
| Content-bound approvals, edits and regeneration | Pass | `review.test.mjs`, `day2.test.mjs`; edited content must be re-approved |
| Bilingual long text, long cells and repeated mapping headers | Pass, split warnings retained | Stress fixtures `compatibility-en.pptx` (24 slides) / `compatibility-zh.pptx` (20 slides), corresponding report JSONs |
| Lossless long-cell splitting | Pass in tests; deliberate stress fixture warning | English row 1 split into 4 continuations; Chinese row 1 into 3. `table-row-split` is visible in reports, not suppressed |
| LibreOffice import and PDF conversion | Pass smoke only | LibreOffice 7.3.7.2; `compatibility-en.pdf` 24 pages and `compatibility-zh.pdf` 20 pages match slide plans |
| Limited visual smoke inspection | Pass within inspected pages | English/Chinese cover PNGs and first mapping-continuation PNGs (English PDF page 16, Chinese page 14); readable, no obvious overflow on these pages |
| Browser review UI mobile viewport | Pass in sandbox Chromium | 390×844 viewport, both languages; controlled label/solver/red card/disabled approval and export; `controlled-en.png`, `controlled-zh.png` |

The stress decks are labeled **Compatibility fixture — automated harness, not human-reviewed**. Automated harness approvals exercise export/layout only; they are not teacher approval evidence. LibreOffice emitted `failed to launch javaldx - java may not function correctly`; conversion still succeeded. See `libreoffice-conversion.log` in the evidence archive. The partial visual check does not establish every page's typography or final printing.

Reproduction commands for the saved conversion fixtures (with LibreOffice installed and an existing evidence directory):

```bash
libreoffice -env:UserInstallation=file:///tmp/edumind-lo-profile --headless --convert-to pdf --outdir /data/edumind-rc1-evidence /data/edumind-rc1-evidence/compatibility-en.pptx /data/edumind-rc1-evidence/compatibility-zh.pptx
pdfinfo /data/edumind-rc1-evidence/compatibility-en.pdf
pdfinfo /data/edumind-rc1-evidence/compatibility-zh.pdf
```

These are validation-environment paths, not download links. Extract the delivered archive to inspect the saved files; no running server is needed for HTML reports or PDF/PPTX.

## Still required before claiming application compatibility

- [ ] Microsoft PowerPoint desktop: open without repair warnings, inspect every slide, edit native text/table cells, save and reopen. Record application/version/OS and resulting deck.
- [ ] WPS Presentation: repeat import, edit, save/reopen and all-page visual checks; record application/version/OS.
- [ ] LibreOffice interactive editing and re-saving: conversion smoke alone does not cover this.
- [ ] Chinese/English font substitution, superscripts, mathematical signs, wrapping, baseline and row/column alignment on the target systems.
- [ ] Every long-text/table continuation, repeated headers, footer placement and printed/PDF page boundaries; confirm no content loss or overlap on all pages.
- [ ] Final teacher review and source licence/attribution wording before distributing or printing standards quotations.

None of the unchecked items was executed in this sandbox. No actual phone, public Preview gateway or deployed container was used for compatibility validation.
