# Trae RC1 Readiness Audit — VeriLesson · 2026-12-23

Independent RC1 readiness audit of the VeriLesson module, run in parallel with the Qoder agent (which is separately writing the Judge Quickstart and Sample Mode; those were not rewritten here).

- **Audited base**: branch `qoder/general-session-uynh82`, commit `70ea17ab7184b417cd401cce609e7aae3bdcd192` (T11, 2026-12-23) — the most recent VeriLesson work (Qoder batch 3, T6–T11). Verified identical to the remote head of that branch at audit start.
- **Audit branch**: `trae/rc1-audit-20261223` (created from `70ea17a`; nothing pushed to `main`, `feat/lesson-copilot`, or any `qoder/*` branch; no merges).
- **Environment**: Linux x64, Node v24.1.0, npm 11.4.2 (Qoder's RC1 validation used Node v22.23.2; counts below are from this environment). No Docker, no system Chromium, no external model, no money spent, no new dependencies.
- **Scope boundaries honored**: no changes to competition submission material or Qoder's in-flight Judge Quickstart; no dependency upgrades; no real external model calls; no secret values printed or committed.

## 1. Test and build results (exact counts)

Commands run from the repository root at `70ea17a` (dependencies installed with `npm ci`, 350 packages):

| Command | Result |
| --- | --- |
| `node --test server/lesson-copilot/*.test.mjs` | **102 tests · 98 pass · 0 fail · 4 skipped** (exit 0) |
| `npm test` (whole repo, `node --test`) | **120 tests · 116 pass · 0 fail · 4 skipped** (exit 0) |
| `npm run build` (tailwind + `vue-tsc --noEmit` + `vite build`) | **exit 0**, built in 39.71 s; only the pre-existing Browserslist/stale-data and >500 kB chunk warnings that `RC1.md` already documents |

The 4 skips are exactly the browser tests gated on `VERILESSON_BROWSER` (2 in `review.test.mjs:307`, 2 in `release.test.mjs:11`). **They could not be executed in this audit environment**: no system Chromium, and the Playwright CDN browser download stalls in this sandbox (verified twice, ~16 KB transferred while `https://cdn.playwright.dev/` itself answers HTTP 200). This is consistent with, not contradictory to, Qoder's reported final gate of 102/102 module and 120/120 repository **with Chromium** (`RC1.md` lines 27–32): the same suites show 0 failures here with only the browser-dependent delta skipped. The non-browser paths of the same features were additionally re-verified live in section 3 below.

After every test run, the test-generated writes to tracked state files (`server/store.json`, `server/evidence-data/traces.json`) were restored from their pre-test snapshots; the working tree was clean before commit apart from the intended doc changes.

### Filename-case conflict (AgentFlowTimeline.vue vs agentflowtimeline.vue) — reproduced, root cause confirmed, fix verified

- **Reproduction (pre-T9)**: in a throwaway git worktree at `31e3d68` (the commit immediately before T9), both files exist and `./node_modules/.bin/vue-tsc --noEmit` fails with exit 2:
  `error TS1149: File name '/tmp/rc1-preT9/src/components/evaluation/agentflowtimeline.vue' differs from already included file name '/tmp/rc1-preT9/src/components/evaluation/AgentFlowTimeline.vue' only in casing.` (matched by include pattern `src/**/*.vue` in `tsconfig.json:22`).
- **Root cause**: git history shows `AgentFlowTimeline.vue` added at `2321a8f` and an identical duplicate under lowercase casing added later at `86e5486`. Both tree entries point to the **same blob** (`03466d8…`, byte-identical content), so on case-sensitive filesystems both files check out and TypeScript aborts the root build; on case-insensitive filesystems (macOS/Windows) the two tree entries collide on checkout.
- **Fix verification at base commit**: T9 (`29d5c2d`) removed the lowercase duplicate. At `70ea17a` only `AgentFlowTimeline.vue` is tracked (`git ls-files` shows one entry), a full grep of `src/` finds **zero imports of either casing** (the component is currently unreferenced), and the full root build passes (exit 0, above). Because the two files were byte-identical and nothing imports either path, **deletion of the duplicate was the correct and complete resolution; a further rename would be inapplicable** (the canonical name already exists with its original history) and was deliberately not forced. No import updates were needed anywhere.
- **Residual note (not fixable in-repo)**: teammates on case-insensitive filesystems who had checked out both variants may see `AgentFlowTimeline.vue` reported as deleted after pulling T9, because the single on-disk file served both names; `git restore src/components/evaluation/AgentFlowTimeline.vue` recovers it. Fresh clones and CI are unaffected.

## 2. Findings by severity

### Critical — none

No incorrect-export path, secret exposure, or build-blocking defect was found in the VeriLesson module at `70ea17a`.

### High

- **H1 · Judge discoverability: root README had no path to VeriLesson** (fixed in this audit). The repository entry point `README.md` (before this audit) mentioned neither VeriLesson nor `server/lesson-copilot/` anywhere; a first-time judge landing on the repo could not discover the RC1 candidate or its start command without already knowing where to look. **Fix applied**: added a short "VeriLesson · RC1 候选模块（独立评审入口）" section to `README.md` (now at lines 50–61) with the two-command start (`npm ci` + `npm run lesson:review`, verified working on default port 4318) and a link to `server/lesson-copilot/README.md`. Kept deliberately minimal so the in-flight Qoder Judge Quickstart can supersede or extend it without conflict.

### Medium

- **M1 · Browser tests unverified in this environment** (evidence gap, not a defect): the 4 Playwright browser tests could not run here (see section 1). Qoder's RC1 evidence claims them passing with Chromium; this audit independently confirms all their non-browser logic (interception, gating, revocation, isolation) via the 98 module tests and the 24-check live smoke run in section 3, but the literal browser assertions remain verified only by Qoder's log, not re-executed here.
- **M2 · Public deployment is loopback-only by default**: `deploy/lesson-review.compose.yml:8` binds `127.0.0.1:4318:4318`. Correct as a safe default, but a judge on another machine cannot reach the prototype without an additional reverse proxy/SSH tunnel, and HTTPS/secure-cookie behavior behind a proxy is explicitly unverified (`RC1.md` line 56). This is a deployment decision for the team, not a code fix — flagged for the RC1 freeze checklist.
- **M3 · Main-app demo credentials would be weak if the whole app were exposed**: `server/index.js:202-206` accepts README-disclosed demo accounts (`reviewer` / `Zhixue2026!`, `student` / `student123`) with admin disabled by default; the login page prefills them (`src/components/login/LoginPanel.vue:31`). This is documented, intended local-demo behavior of the main EduMind app and is **not part of the VeriLesson deployment target** (`lesson-review` compose serves only `server/lesson-copilot/review-server.mjs`, see `Dockerfile:39-48`). No change made (documented behavior; altering it would break the local demo and touch main-app submission material). Recorded so nobody exposes the full app publicly without replacing demo auth.

### Low

- **L1 · Malformed `Origin` header yields 500 instead of 403**: `review-server.mjs:41` calls `new URL(request.headers.origin)` unguarded; a syntactically invalid `Origin` on a POST/DELETE throws and surfaces as a generic 500, though the request is still rejected (no security impact — writes stay blocked). Browsers always send well-formed `Origin`. Not fixed to keep the server diff at zero during freeze; one-line guard if desired post-RC1.
- **L2 · CSP allows `unsafe-inline` scripts/styles** (`review-server.mjs:33`): required by the single-file inline `review-app.html`; acceptable for the prototype, noted for hardening later (external stylesheet/script with hashes or nonces).
- **L3 · Per-request synchronous state writes**: `access-usage.js:97` and `review-store.js` persist counters atomically per request (correct but throughput-limited; already documented as single-process local-file persistence). No action for RC1.
- **L4 · Root README link table lacks VeriLesson source-reading entry**: the "从哪里读源码" table (`README.md` near the end) still lists only main-app entry points. Covered sufficiently by the new H1 section; not separately edited to minimize diff.

### Informational (verified-good, no action)

- No secrets: a repo-wide pattern scan (`sk-…`, `AKIA…`, `AIza…`, `ghp_…`, `xox…`, long Bearer tokens) over `src/ server/ scripts/ experiments/ deploy/ public/` and config files found **zero matches**; the built client bundle `dist/assets/` contains no `LLM_API_KEY` and no key material — its only credential-like string is the README-disclosed demo prefill noted in M3. The model key, when configured, is read only server-side (`server/lesson-copilot/generation.js:30-32`) and is never sent to the client; `.env` variants are gitignored with `!.env.example` allowlisting (`server/lesson-copilot/.env.example` contains only placeholders/budgets).
- Usage budget and rate limiting are real and durable: verified live (section 3) — 429 + `Retry-After: 60` after the configured 120 req/60 s per peer; budgets persist via atomic 0o600 writes; limits keyed on socket peer, not forwarded headers (`access-usage.js:86-98`).
- Error degradation is comprehensive: `generation.js:2-19` maps missing-key/missing-url/timeout/non-json/empty-response/request-failed/invalid-output and all budget reasons to labeled offline Sample Mode; live lessons carry `degradationReason` and honest footers; the exporter re-labels decks "Sample Mode — Offline template mode — …".
- Defense in depth on export: `review-server.mjs:75-86` refuses controlled lessons (409), empty approved sets (409), forged bodies (400); the low-level exporter independently re-validates every answer and filters both slides and mapping tables against current approved sources (`pptx-export.js:241-277`) and hard-refuses controlled lessons (`pptx-export.js:349`). Verified live, including the exported file itself (section 3).
- CCSS pack is exactly the 17 supplied clauses (`curriculum/ccss-g7-g8-algebra.json`, `7.EE.A.1`…`8.F.B.5`) with `not_verified` and source URLs preserved; benchmark rerun reproduces the committed numbers exactly (raw fixtures: 15 intercepted / 15 correct-but-blocked / 35 exported / 0 incorrect; controlled: 10/10 intercepted, 0 exported).

## 3. Live judge-journey verification (all four checkpoints)

A live server was started (`node server/lesson-copilot/review-server.mjs`, isolated review dir, empty `LLM_API_KEY`/`LLM_API_URL`) and exercised end-to-end — 24 checks, **24 PASS / 0 FAIL** (script: one-shot Node smoke run; raw results with server log retained at `/tmp/verilesson-smoke/smoke-results.json` in the audit environment, not committed):

| Judge checkpoint | Live evidence |
| --- | --- |
| (a) Wrong answer blocked | One-click Controlled Test Case creates a lesson whose E2 answer is injected `x = 999` while the independent solver returns 4; the item is `failed`, red-carded, marked "Controlled Test Case — injected, not natural", excluded from PPTX; approving it returns **422**; exporting the controlled lesson returns **409** |
| (b) Verification report | `Verification Report & Teacher Review` heading with counts; per-item cards show generated answer vs deterministic solver side by side; `GET /api/lessons/:id/report.html` → 200 with controlled labels and HTML-escaped content (verified with an injected `<img onerror>` payload) |
| (c) Teacher approval gate | Per-card Approve/Edit/Reject/Regenerate; export button disabled until `eligibleCount > 0`; export before any approval → **409**; edits invalidate approval and re-run validation |
| (d) PPTX export | After approving one objective, export → **200**, `application/vnd…presentationml.presentation`, valid ZIP (PK magic, 44,064 bytes, `X-VeriLesson-Approved-Count: 1`); slide XML inspected: only the approved item's content appears, other sections render headers only, no injected `999` in any text run (matches are XML coordinates like `cx="9997135"`) |

Security-relevant live checks in the same run: health identity (`sampleMode:true`, `externalModelEnabled:false`); public session cookie is HttpOnly + SameSite=Strict (signed, server-side owner); cross-origin POST → 403; foreign public session reading another owner's lesson → 404; invalid reviewer token → 403; forged export body → 400; client-supplied `sources` in create → 400; rate limit 429 with Retry-After; sample-mode degradation reason present on every lesson.

**3-minute assessment**: once a judge reaches `server/lesson-copilot/README.md` (now possible from the root README via the H1 fix), the journey `npm ci` → `npm run lesson:review` → open `http://localhost:4318` → click "Controlled Test Case" (see a) → read the report cards and read-only report link (b) → generate an ordinary lesson and approve one item (c) → "Export approved PPTX" (d) is comfortably under 3 minutes of interaction; `npm ci` with a warm npm cache takes ~15 s here (cold cache adds a few minutes, inherent to any Node prototype). The `npm run lesson:review` command was verified to start on default port 4318 and serve the UI.

## 4. Fixes made in this audit

1. `README.md` — added the "VeriLesson · RC1 候选模块（独立评审入口）" section (lines 50–61 in the new file): 2-command start, port, one-line description of the verification/approval/export contract, link to the module README. No other files changed.
2. Restored test-generated writes to `server/store.json` and `server/evidence-data/traces.json` after test runs (no content changes committed).

Nothing else was modified: no server/module code changes, no dependency changes, no test changes, no changes to Qoder's T6–T11 material or the in-flight Judge Quickstart.

## 5. Explicitly unverified in this audit (never claimed as verified)

- **Real external model end-to-end**: no live model call was made (module is offline Sample Mode by design; `LLM_API_KEY` was empty). Live-model accuracy, cost, quotas and natural error rates remain unmeasured — consistent with the benchmark's `naturalModelErrors: { evaluated: false }`.
- **The 4 Playwright browser tests**: not re-executed here (no Chromium; Playwright CDN download blocked in sandbox). Verified only via Qoder's RC1 evidence plus this audit's live HTTP/UI-level equivalents.
- **PowerPoint / WPS / font rendering and printing**: not available in this environment. Only the PPTX package structure and slide text were inspected programmatically; `PPTX-COMPATIBILITY.md`'s pending items stand.
- **Docker build / container startup / restart persistence**: Docker unavailable in this audit environment (as in Qoder's). Only the Node cold-start deployment test (`deployment.test.mjs`, pass) and compose/Dockerfile static review were possible.
- **Live public deployment / gateway reachability / HTTPS / reverse-proxy secure-cookie behavior**: nothing was deployed or exposed publicly in this audit; the compose default is loopback-only.
- **Real teacher approval of content and CCSS teaching alignment / licensing**: out of scope of an automated audit; the 15 correct-but-unsupported benchmark blocks remain a real, disclosed limitation.

## 6. Remaining risks for the RC1 freeze (2026-12-24 evening)

1. Decide the public-exposure path (M2): reverse proxy with HTTPS in front of `lesson-review`, or judges run locally; secure-cookie behavior behind TLS termination is unverified.
2. Re-run the 4 browser tests on a machine with Chromium before freeze (M1) to close the last evidence gap on the 102/102 and 120/120 claims.
3. Teammates on macOS/Windows pulling across T9 should restore `AgentFlowTimeline.vue` if it shows as deleted (see section 1 residual note).
4. The 15 correct-but-unsupported answer types (no/infinite solutions, powers, roots, functions, systems) stay blocked and labeled — accepted limitation, do not present as full coverage.
5. Keep `main`/`feat/lesson-copilot` untouched until the team's own release decision; this audit branch makes no merge claims.
