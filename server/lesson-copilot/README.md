# VeriLesson

**From AI-generated to teacher-approved** — offline lesson planning for Grade 7–8 mathematics teachers. This module stays independent of the EduMind server, database, frontend and model provider. Runtime dependencies are Node standard libraries and the existing `pptxgenjs`; no dependency was added.

## Run the teacher review service

```bash
npm ci
npm run lesson:review
```

The standalone service listens on port 4318. `VERILESSON_PORT` changes the port; `VERILESSON_REVIEW_DIR` changes the backend review directory (default `output/verilesson/reviews`, ignored by Git). It generates offline templates only, even if model environment variables exist. It does not call an external model or require an API key.

Select **English** (default) or **中文**, a Curriculum Pack, and a chapter. The hand-checked chapter is `Linear equations` / `一元一次方程`; other chapters generate explicitly incomplete, Unverified skeletons. Curriculum quotations retain their original language and are never translated or invented.

Each item has **Approve / Edit / Reject**. Edit opens fields; **Save edit & recheck** resets approval and recomputes validation. Reject enables **Regenerate this item**; only that item is replaced, using a deterministic equation template. The replacement is pending, not automatically approved. Review state, item fingerprints, lesson versions and before/after history persist in backend JSON files using atomic replacement. Optimistic version checks prevent stale teacher actions.

To see a real interception: edit example E2's solution to `x = 999`. The independent solver returns 4; the card turns red, Approve is disabled, the backend rejects an approval attempt, and the item is excluded from PPTX. Approve E1 to enable a partial export; E2 remains excluded. Repair E2 to a directly stated equation and a correct numeric solution, then approve again, or reject and regenerate it. History retains the failed answer.

This is a **single-teacher, trusted-local service**, not a multi-tenant public deployment. It has JSON/body limits, same-origin write checks, content escaping, no CORS, and a restrictive CSP. Authentication, account authorization and multi-process persistence are outside this batch; put authentication in front of it before shared/public exposure. The backend is the approval authority; browser storage contains only the current lesson ID, never approvals.

## Verification and export contract

Every generator returns both the original `validationReport` (T1–T3 compatibility: `passed/rejected/unsupported`) and a structured `verificationReport` (`verification-report/v1`):

- Item key, type, group, ID, question/content, generated answer and worked solution.
- Independent `solverResult`: equation, variable, numerical solution, hand-checked expected answer and method/status. Unsupported questions remain `unverified`; generated check metadata is never solver authority.
- Verification `status`: **passed / failed / unverified**.
- `curriculumEvidence`: **Verified / Unverified**, pack ID, `source_url`, verified original quotations, and `simulated` marker. Missing or unverified sources never become a standards claim.
- Teacher `reviewStatus`, content fingerprint, export `eligible` and interception reason.

Content-only objectives, concepts, difficulties and activities have a `not-applicable` mathematical solver; their content-only check is not an assertion that mathematics was independently solved. They also require explicit teacher approval. Mathematical answer checks cover examples, all homework and all assessment items.

The export library rechecks displayed answers, ignores cached validation flags, requires approval bound to the exact current item and input, and filters both lesson content and mapping tables. Changed answers, explanations, curriculum IDs or pack/input invalidate previous approval. Failed, unverified, rejected and pending items never enter slide content. Caller-supplied mapping text cannot override approved current sources. Empty low-level plans contain only section chrome, not generated lesson items; the HTTP API/CLI refuses an empty approved export.

### HTTP API

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/` | Standalone English/Chinese review UI |
| GET | `/api/curriculum-packs` | Pack metadata, clauses and source flags |
| POST | `/api/lessons` | `{input:{language, curriculumPack, chapter, ...}}`; client sources/approvals forbidden |
| GET | `/api/lessons/:id` | Saved sources, fresh reports, version and history |
| POST | `/api/lessons/:id/review` | `{key, action, expectedVersion, fingerprint, changes?}`; actions `approve/edit/reject/regenerate` |
| GET | `/api/lessons/:id/report.html` | Self-contained escaped read-only report; red failed answers |
| POST | `/api/lessons/:id/export` | JSON `{}` only; persisted approved + passed items; no client items/overrides |

Export returns 409 when there are no eligible items. Approval of a failed/unverified answer returns 422. Stale version/fingerprint returns 409. A forged export body returns 400. Tests directly call this endpoint; hiding buttons is not the gate.

### CLI

```bash
npm run lesson:pptx -- output/verilesson/reviewed.pptx <saved-lesson-id>
```

Uses the same persisted review state and writes editable PPTX, `.report.json` and `.report.html`. Without an approved saved lesson, the CLI writes reports only and exits with code 1. There is no auto-approve/skip-review option. Do not treat a template as teacher-approved.

## Pluggable Curriculum Packs

`curriculum/index.js` exports `registerCurriculumPack`, `getCurriculumPack`, `listCurriculumPacks`, pack-scoped clause queries, and `curriculumEvidence`. The contract is:

```js
{
  metadata: { id: 'example-pack', title: 'Example pack', displayTitle: 'Example pack', grades: '7–8', version: 'Planned' },
  source_url: null,
  verified: false,
  simulated: true,
  clauses: [{ id: 'PLANNED', text: '', source_url: null, verified: false, status: 'pending source verification', simulated: true }]
}
```

Registered packs are validated and immutable. Verified clauses require nonempty text, a source URL, a verified pack and non-simulated data. Generation prompts include only verified clauses from the selected pack. Model-supplied unknown/unverified IDs are stripped.

- **`cn-math-2022`**: preserves all original China 2022 mathematics quotations, IDs, source URLs and manual verification records in `curriculum/math-2022.json`. Scope: the fourth stage (Grades 7–9), linear equations. No source text was changed.
- **`us-common-core`**: **Planned / pending source verification**. `simulated: true`, `verified: false`, `source_url: null`; the one internal `CCSS-PLANNED` placeholder has **empty text**, not an official CCSS identifier or quotation. No CCSS clause wording or source URL was supplied from memory. All alignment stays **Unverified**, including exported slides. Verified mathematical answers may be teacher-approved/exported, but that does not establish CCSS alignment.

Both packs run through generation, diagnostics/scoring, differentiated homework, mapping, verification, teacher review, editing, regeneration and real PPTX XML inspection in both languages. The CCSS tests and reports explicitly mark data simulated.

## Module files

| Files | Purpose |
| --- | --- |
| `curriculum/index.js`, `curriculum/math-2022.json` | Pack interface and preserved China source data |
| `localization.js`, `templates/yiyuan-yici-fangcheng.js` | Hand-checked bilingual teaching templates; no standards translation |
| `schema.js`, `lesson-design.js`, `homework.js`, `diagnostics.js` | Generators and original schema/scoring behavior |
| `checks.js`, `answer-validation.js` | Safe linear solver, displayed-answer and explanation checks |
| `review.js`, `review-store.js` | Unified report, content-bound approval, persistent state and history |
| `review-server.mjs`, `review-app.html`, `result-view.js` | Independent review API, interactive UI and offline report |
| `mapping.js`, `pptx-export.js`, `export-pptx.mjs` | Pack-scoped mapping and approval-gated editable export |
| `*.test.mjs` | Existing and new offline regressions |

## Tests and limitations

```bash
node --test server/lesson-copilot/*.test.mjs
npm test
```

Baseline: **58 module tests / 76 repository tests**, all retained. Existing content/pagination fixtures explicitly perform teacher approval; production generators never do. New cases cover both packs/languages, forged HTTP export payloads, backend persistence, stale approval/version/fingerprint, failed edits, explanation tampering, single-item regeneration, fake model evidence and HTML escaping. No real external model is used. Browser tests run when `VERILESSON_BROWSER` points to an installed Chromium executable; no browser/test dependency was added.

Known boundaries: only hand-checked template questions or directly stated, uniquely solvable linear arithmetic equations can pass deterministic answer verification. Unknown multiple-choice/judgment/open questions, nonlinear equations and unverified long worked solutions remain blocked. PPTX is native editable text/tables with deterministic pagination and lossless long-cell splitting; final font rendering in PowerPoint/WPS still needs human review.

The unrelated EduMind root build currently has a baseline filename-casing conflict (`AgentFlowTimeline.vue` vs `agentflowtimeline.vue`); this batch does not change those files.

Full repository tests write `server/evidence-data/traces.json` and `server/store.json`; do not commit generated test state or overwrite pre-existing developer changes.
