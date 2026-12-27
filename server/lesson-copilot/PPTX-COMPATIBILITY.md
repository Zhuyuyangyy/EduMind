# PPTX compatibility checklist — RC1 candidate

## Submission-readiness rerun — 2026-12-27

Fresh bilingual stress decks were generated and imported using **LibreOffice 7.3.7.2**: **51 English / 41 Chinese PDF pages**, matching the plans, **23 / 16** native mapping tables and **11 / 7** long-row continuations. The tracked `experiments/rc1-evidence/verify-pptx.py` reran ZIP CRC, XML/relationship parsing, repeated headers, exact native table-cell reconstruction, all 40 PDF row markers/LONG-END and page-bound word boxes; all passed. It also checked the judge's ordinary two-click deck contains native E1, excludes E2/E3/E4/HW-B1/PRE-1 and has no `x = 999`. This is synthetic/automated approval evidence only.

English PDF page 28 and Chinese page 25 were rendered and visually inspected: readable selected long tables, no observed footer overlap on those pages. **Not all-page or all-glyph certification.** `fc-match 'Microsoft YaHei'` returned DejaVu Sans; actual Chinese fallback rendering was readable, not proof of YaHei installation. Fonts remain declared, not embedded. LibreOffice's Java warning is retained; conversion completed. **Pending — 待 PowerPoint 实机核:** desktop PowerPoint/WPS open-without-repair, native edit/save/reopen, complete font substitution/continuation/printing checks and human teacher review. No public deployment/phone/Preview claim.

Reproduce after creating an ignored evidence directory, with LibreOffice and Poppler already installed: run `npm run lesson:compatibility -- <directory>`, headless-convert both decks to PDF, run `pdftotext -layout` and `pdftotext -bbox-layout`, then `python3 experiments/rc1-evidence/verify-pptx.py <directory>` with the judge test artifacts included. The delivered archive contains the decks/PDFs/text/bboxes/logs, screenshots and validator. Current structured result is `experiments/rc1-evidence/pptx-validation.json`.

## Previous evidence-hardening pass — 2026-12-25 (historical)

The earlier evidence is retained in Git history and its earlier delivered archive. `npm run lesson:compatibility -- <existing-evidence-directory>` reproduces the bilingual synthetic stress decks. No images replace editable PPTX content; approvals are explicitly **automated harness**, not a teacher review.

An initial LibreOffice render exposed **Chinese long-table/footer overlap** despite lossless XML. The table-only line-height factor was raised from 1.32 to 1.65; pagination now allocates fewer characters per continuation row. The regression test preserves CJK line-box safety and all characters. The archive retains `initial-zh-mapping-footer-overlap.png`, rather than hiding the initial failure.

After the fix, LibreOffice **7.3.7.2** imported and converted English/Chinese stress PPTX into **51 / 41-page PDFs**, exactly matching slide plans (this pass, not historical counts). Native mapping tables are **23 / 16**; first long rows explicitly split into **11 / 7** continuations. ZIP CRC, all XML parsing, internal relationship targets, repeated headers, actual native-cell ID/content/curriculum reconstruction and all 40 PDF row markers plus LONG-END passed. All extracted PDF word boxes are inside page bounds. A limited mapping-cell/footnote check passed; it is not exhaustive all-glyph visual certification. Selected English/Chinese mapping pages and a Chinese objective page were visually inspected. LibreOffice's Java warning is retained in `libreoffice-conversion.log`; import/conversion succeeded.

**Fonts:** PPTX declares `Microsoft YaHei` in text/table runs and theme; fonts are not embedded or redistributed. If absent, PowerPoint/WPS/LibreOffice substitute system fonts. This sandbox's `fc-match` default for YaHei is DejaVu Sans; observed Chinese rendering used the available fallback chain, not proof that YaHei is installed. A font match alone does not certify CJK rendering. Operators should install a legitimately licensed CJK font (for example Noto Sans CJK/Source Han Sans), check the actual editor's substitution, every continuation and mathematical glyph, edit/save/reopen and re-export PDF. Do not assume identical line metrics across editors.

**Pending — 待 PowerPoint 实机核:** PowerPoint desktop and WPS open without repair warnings, native edit/save/reopen, target-system font substitution, every page's visual layout/printing and real teacher approval. LibreOffice headless conversion is an opening/import smoke test, not interactive edit/resave certification. Docker/public phone/Preview gateway remain unverified. The evidence archive includes `verify-pptx.py`, PDF text/bounding boxes, logs and corrected screenshots for reproduction.

## Historical checks — 2026-12-23 (inherited, not rerun counts)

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
