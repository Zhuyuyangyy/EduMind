# VeriLesson

**From AI-generated to teacher-approved** — independent Grade 7–8 mathematics lesson review. The judge service uses offline templates only; it neither calls an external model nor requires a model API key. Runtime uses Node standard libraries and the existing `pptxgenjs`. No EduMind dependency was added.

## Current submission-readiness pass — 2026-12-27

Before editing, source `qoder/general-session-r41day` HEAD was exactly **`8f7a6d636b3b45072a5334c5a3b84763a167ec19`**, a descendant of **`240c341232b9a41ab7a7097fdd826716e5f85d65`**. Destination is **`qoder/general-session-g171ah`**. Remote `main` and `feat/lesson-copilot` were checked read-only and remain protected. Final full suite: **158 passed / 0 failed / 0 skipped**, actually rerun with Chromium; module **140 / 0 / 0** is a subset. Build exited **0**. Previous 139/121 counts are inherited, not this pass's results. See [current report](../../experiments/rc1-evidence/REPORT.md) and [provenance](../../PROVENANCE.md).

`npm run lesson:health` checks local judge health, not provider reachability. `npm run lesson:e2e -- --check` checks configuration only. `npm run lesson:e2e` uses the **existing** optional design/homework generators, persisted independent checks, automated harness review and PPTX, never a public live feature. Each CLI attempt writes a fresh ignored `output/verilesson/e2e/run-*` directory printed as `evidenceDirectory`. IP/loopback/reserved fixture endpoints cannot qualify as real-provider readiness; even accepted configuration needs operator provenance/usage authorization. Both generators use a fixed 30-second timeout and no retries. Exit **0** needs both live generators, eligible answer content from each and nonempty harness export; **2** means live acceptance not achieved; execution/screenshot failure is nonzero and screenshot status is retained. `--sample` makes no external calls. Diagnostics remain offline; automatic approvals are **not human teacher evidence**. **Real external model: Not run.** Mason's 20-minute hard-stop checklist and three screenshot criteria are in the root README.

`npm run lesson:compatibility -- <evidence-directory>` creates labelled bilingual synthetic long-table fixtures, retaining split warnings. This pass actually re-imported them with LibreOffice 7.3.7.2 into **51 / 41** PDF pages; native-table reconstruction and PDF bounds passed. PowerPoint/WPS actual-device edit/save/font checks remain Pending. Docker image/container/public Preview remain Pending. Natural and controlled real-model 50-question arms remain **Planned**, separate from the executed 50 offline + 10 injected fixture regression; see `experiments/rc1-evidence/benchmark-plan.json`. No teaching or public-model feature was added.

## Start and review

```bash
npm ci
npm run lesson:review
```

The service binds `0.0.0.0:4318`. `/` is the bilingual review UI: click **Sample Mode — Load demo lesson** once to load synthetic Common Core linear-equations data in the selected language, regardless of the current chapter/pack fields. Every item starts pending teacher review; there is no auto-approval. `/sample` auto-loads that demo in a new session and preserves an existing saved review on reload. The same button returns from a Controlled Test Case to a fresh ordinary sample. `/health` reports the RC1-candidate identity and offline/single-process boundaries. `VERILESSON_PORT` changes the port and `VERILESSON_REVIEW_DIR` changes persistence (default `output/verilesson/reviews`, ignored by Git). See `.env.example` for all request budgets and rate limits, without credentials. Node 22+ supports the documented `--env-file` invocation.

See the English [Judge Quickstart](../../README.md#judge-quickstart--rc1-evidence-review) and [deployment checklist](../../deploy/VERILESSON-CHECKLIST.md). No public origin or HTTPS deployment has been verified in this finishing pass.

Select English or 中文, a Curriculum Pack and a chapter. `Linear equations` / `一元一次方程` has hand-checked templates; other chapters produce explicitly incomplete, Unverified skeletons. Standards quotations retain their supplied original language.

Each card has Approve / Edit / Reject. Save edit & recheck invalidates approval and recomputes validation. Regenerate this item replaces only a rejected item with a deterministic template and leaves it pending. Backend JSON files persist fingerprints, versions, history and approvals through atomic replacement. Stale version/fingerprint writes are rejected. Browser storage holds only the current lesson ID, never approval authority.

**Controlled Test Case** is a one-click deliberate E2 answer injection: `x = 999`, while the independent solver returns 4. Cards and reports label it injected, not a natural model error. Approval and export of the entire controlled lesson are forbidden by the server and low-level PPTX exporter, even after repairing its answer. Generate a fresh ordinary lesson for a usable review/export workflow. Editing an ordinary lesson to a wrong answer also triggers interception; its remaining correctly reviewed items can be exported separately.

## Access, budgets and public exposure

All generation is Sample Mode, including requests admitted within budget. No provider costs, tokens, free quotas or live-model performance are inferred.

- Lifetime admission counters: public pool 20, reviewer pool 80, global 100 by default, plus each reviewer grant's own budget. Reservation is synchronous before asynchronous generation; counts persist across restarts. Exhaustion stops budgeted admission and explicitly returns offline Sample Mode with a reason code; sample generation does not consume another admission.
- API rate limit: default 120 per socket peer (public) or grant (reviewer), and 600 globally per 60 seconds. Forwarded client headers are not trusted. Rate exhaustion returns 429, Retry-After and Sample Mode metadata; `/sample` remains an entry, but its API calls are still rate-limited.
- Public sessions use a server-signed HttpOnly SameSite=Strict cookie. Lessons are bound to their server-side owner; other public sessions and reviewer grants cannot read, edit or export them.
- Reviewers use random, server-issued access tokens, with at most 24 hours validity. Only token digests are stored as grants. Every protected API request checks expiry/revocation. The UI exchanges the token for an HttpOnly SameSite=Strict cookie and clears its input. Leaving reviewer access returns to the separate public session.

A local administrator can issue and revoke grants using the same review directory as the running service:

```bash
npm run lesson:access -- issue 3600 10
npm run lesson:access -- revoke <grant-id>
```

Issuance prints a one-time credential: share privately, never commit it, put it in a URL or retain it in evidence logs. The grant ID is not the credential. Do not delete persistence to bypass budgets. CLI issuance updates a separate grant file, read on each server authorization.

This is **single-process, local-file persistence**, not a multi-worker/replica service, full account system or monetary hard-budget service. Before internet exposure, provide HTTPS, an authenticated administrative boundary, storage lifecycle controls and an independently reviewed reverse-proxy configuration. `Secure` cookies are set for direct encrypted sockets; TLS termination/secure-cookie handling behind a proxy is not verified. The supplied Compose file binds the host port to loopback, drops capabilities and uses a non-root, read-only service with a persistent data volume.

## Verification and export contract

Generators retain the original `validationReport` and structured `verification-report/v1`. Reports include item key/question/answer/worked solution, deterministic solver result, passed/failed/unverified status, curriculum evidence, current review status/fingerprint, export eligibility and interception reason. Content-only objectives/concepts/activities use a not-applicable answer check, not a claim of independently solved mathematics; they still need explicit review.

The exporter independently rechecks displayed answers and content-bound approval, ignores cached validation flags and filters both slide content and mapping tables. Changed answers, explanations, curriculum IDs, pack or input invalidate approvals. Pending/rejected/failed/unverified mathematical items never enter content. Unverified curriculum alignment remains labeled Unverified even if a mathematically verified, teacher-approved item is exported. Caller-supplied mappings cannot override current sources. HTTP/CLI refuse empty approved exports; controlled lessons are never exportable.

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/`, `/sample`, `/health` | Review UI, explicit sample entry, health |
| GET | `/api/access` | Current pool/usage/expiry; no credential output |
| POST / DELETE | `/api/reviewer-session` | Empty JSON + server-issued Bearer token / leave reviewer session |
| GET | `/api/curriculum-packs` | Pack clauses and source flags |
| POST | `/api/lessons` | `{input:{language,curriculumPack,chapter,...},controlledTestCase?:boolean,sampleMode?:boolean}`; no client sources/approval |
| GET | `/api/lessons/:id` | Owner's fresh reports, sources, version and history |
| POST | `/api/lessons/:id/review` | `{key,action,expectedVersion,fingerprint,changes?}`; approve/edit/reject/regenerate |
| GET | `/api/lessons/:id/report.html` | Escaped read-only report with failed/controlled labels |
| POST | `/api/lessons/:id/export` | JSON `{}` only; server-owned approval-gated PPTX |

No eligible export or stale version: 409. Failed/unverified/controlled approval: 422. Forged export body: 400. Other-owner lesson: 404. Expired/revoked access: 403. Rate exhaustion: 429. Body limits, same-origin writes, escaping, no CORS and a restrictive CSP are enforced; hiding buttons is not the security gate.

```bash
npm run lesson:pptx -- output/verilesson/reviewed.pptx <saved-lesson-id>
```

The local CLI uses persisted review state, produces editable PPTX plus JSON/HTML reports, and has no auto-approve option. Without eligible saved approval it emits reports only and exits 1. It is a trusted local administrative tool, not a public authorization endpoint.

## Curriculum Packs

`curriculum/index.js` exposes immutable registered packs and pack-scoped evidence. Unknown IDs are stripped and retained as `unverifiedCurriculumIds`; mixed verified/unknown mappings cannot be upgraded by repeated normalization.

- `cn-math-2022`: unchanged original China 2022 mathematics quotations, source URLs and supplied manual verification records; fourth stage/linear-equation scope.
- `us-common-core`: 17 supplied Grade 7–8 CCSS algebra clauses, preserved byte-for-byte in `curriculum/ccss-g7-g8-algebra.json`, including source/cross-check URLs, notes, verification metadata and `not_verified`. It is no longer simulated. Candidate template mappings use `7.EE.B.4` and `8.EE.C.7`.

Verified here means supplied source-text evidence, **not** independent re-fetching by this batch, comprehensive teaching alignment or verification of every subclause's mathematical support. Source licensing/attribution still needs review; per-standard web pages were not used; the supplied `8.F.B.5` trailing `Geometry 8.G` is intentionally preserved for later source review. Do not rewrite supplied source text to hide this boundary.

## Deployment and benchmark

```bash
docker compose -f deploy/lesson-review.compose.yml up --build -d
npm run lesson:benchmark
```

The benchmark prints its summary; an optional filename argument writes the full JSON report and requires an existing parent directory. The Docker target is `lesson-review`; it is independent of the main EduMind database and model credentials. **Docker was unavailable in this validation environment: image build/container startup are not verified.** Node cold-start/health/Sample Mode were actually tested.

The v0.1 benchmark uses 50 fixed synthetic questions (25 per grade), a separate reference corpus and separate hand-encoded raw outputs, plus 10 deliberately corrupted variants. It is not a real model comparison or human review. Committed results are `experiments/lesson-benchmark-v0.1.results.json`: 15 correct-but-unsupported answers remain blocked; 35 raw items export; all 10 controlled errors are intercepted; no incorrect export occurs. References need external peer review. See `RC1.md` for limitations and the complete release gate.

## Tests and compatibility

```bash
node --test server/lesson-copilot/*.test.mjs
npm test
npm run build
```

Set `VERILESSON_BROWSER=/usr/bin/chromium` to run the existing Playwright-backed browser tests instead of skipping them. Set `VERILESSON_EVIDENCE_DIR` to an existing output directory for screenshots and review/PPTX fixtures. No new browser dependency is required. Historical T11 validation recorded 102/102 module and 120/120 repository tests, zero skips; see `RC1.md` for that earlier run. Full tests write `server/evidence-data/traces.json` and `server/store.json`; preserve prior work and restore only test-generated changes.

**RC1 finishing validation (2026-12-24):** confirmed source `qoder/general-session-uynh82` at `70ea17ab7184b417cd401cce609e7aae3bdcd192` with a clean tree, then created `qoder/general-session-dqou4n`. Baseline full suite: **120 passed, 0 failed, 0 skipped, 0 cancelled, 0 todo**. Final full suite with Chromium and empty `LLM_API_KEY`/`LLM_API_URL`: **123 passed, 0 failed, 0 skipped, 0 cancelled, 0 todo**, including three added sample-workflow browser cases. Focused `release.test.mjs`: **5 passed, 0 failed, 0 skipped** (a subset, not extra full-suite tests). Baseline and final `npm run build` both exited **0** (Tailwind, `vue-tsc --noEmit`, Vite); existing stale Browserslist-data and large-chunk notices remain. No failing baseline code or dependencies needed repair. Local browser checks are not a public deployment or actual judge-phone test.

Safe deterministic verification covers hand-checked templates and directly stated, uniquely solvable linear equations. No/infinite solutions, nonlinear/radical/exponent/system/function and unsupported long-solution cases remain Unverified. PPTX is native editable text/tables, with tested pagination and lossless long-cell splitting. LibreOffice bilingual conversion and limited visual smoke checks passed; PowerPoint/WPS editing, font rendering and final printing are **not verified**. See `PPTX-COMPATIBILITY.md` and `experiments/lesson-rc1-verification.json` for exact evidence boundaries.
