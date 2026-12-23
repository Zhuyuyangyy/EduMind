# VeriLesson RC1 candidate — T6–T11

2026-12-23 · `zhuyuyangyy/edumind` · authorized outcome branch `qoder/general-session-uynh82`.

**Candidate only, not a release/deployment/merge.** Source baseline was `qoder/general-session-ch4nyo` at `31e3d68f9d74d3cae572b53ae372072d2b816137`; the work began with a clean tree. No real external model, model key, new EduMind dependency or student data was used. `main` and `feat/lesson-copilot` are not publication destinations. The final T11 commit and verified publication SHA are reported in the delivery message and evidence archive's publication record; this document does not assert an unperformed push.

## Implementation and checkpoints

All counts below are the **whole module regression gate at that checkpoint**, not the number of new tests for an individual feature. Checkpoint command: `node --test server/lesson-copilot/*.test.mjs` (browser was not enabled at T6–T10; two browser cases were explicitly skipped).

| Task | Commit | Checkpoint pass / skip | Implemented evidence | Remaining boundary |
| --- | --- | --- | --- | --- |
| T6 CCSS | `682928b` | 86 / 2 | Exact supplied 17-clause JSON; non-simulated US pack; unknown/mixed IDs stay Unverified; `curriculum.test.mjs` | Supplied evidence only; no fresh web verification or licence check |
| T7 controlled injection | `3463666` | 88 / 2 | One-click injected E2=999 vs solver=4; persisted non-natural label; server and low-level export prohibition; `controlled.test.mjs` | Demonstrates controlled interception, not natural model error rate |
| T8 access/usage | `a85e66c` | 94 / 2 | Durable public/reviewer/global/per-grant request admission; limits/429; signed public ownership; expiring/revocable reviewer grants; `access-usage.test.mjs` | Single process/files; not provider token/currency budgets or full accounts |
| T9 deployment | `29d5c2d` | 95 / 2 | Dedicated Docker/Compose target; health/env/sample entry; actual Node empty-directory cold start; remove identical lowercase Vue duplicate; `deployment.test.mjs` | Docker image/container not run; internet exposure not approved |
| T10 benchmark | `da048a0` | 98 / 2 | Fixed 50 questions, separate reference/raw fixtures, 10 controlled variants, actual PPTX XML and timings; `benchmark.test.mjs`, committed results JSON | Synthetic fixtures, not live model; 15 correct unsupported blocks; reference peer review pending |
| T11 RC1 verification | Final T11 commit | 102 / 0 | Final bilingual Chromium review/access tests; all-repository tests/build; compatibility checklist and this candidate note | PowerPoint/WPS, full-page typography/print and actual phone/Preview not verified |

Checkpoint logs are included in the evidence archive. T9 also reproduced root TS1149 before removing the duplicate, then passed root build. The uppercase `AgentFlowTimeline.vue` was unchanged; no broad frontend refactor was made.

## Final actual test gate

From repository root:

```bash
VERILESSON_BROWSER=/usr/bin/chromium VERILESSON_EVIDENCE_DIR=/data/edumind-rc1-evidence LLM_API_KEY= LLM_API_URL= node --test server/lesson-copilot/*.test.mjs
VERILESSON_BROWSER=/usr/bin/chromium VERILESSON_EVIDENCE_DIR=/data/edumind-rc1-evidence LLM_API_KEY= LLM_API_URL= npm test
npm run build
```

Final results: module **102 passed, 0 failed, 0 skipped**; repository **120 passed, 0 failed, 0 skipped**; root build **exit 0**. Logs: `module-final.log`, `repository-final.log`, `build-final.log` in the evidence archive. Existing Browserslist/stale-data and large-chunk notices remain; no dependency updates were made to suppress them. Full-test writes to tracked traces/store were restored from their immediately pre-test snapshots; no generated runtime state is part of the changes.

Node v22.23.2 on Linux x64; sandbox Chromium `Google Chrome for Testing 152.0.7977.82`. Browser tests use a 390×844 viewport in English/Chinese and assert explicit controlled labels, red wrong answer, independent solver value, disabled approval/export, reload persistence, public and per-grant Sample Mode fallback, cross-pool isolation and immediate grant revocation. The review UI made no external requests or JavaScript page errors during those tests. This is not a test on the user's actual phone.

`/health` and `/sample` also answered from the detached standalone server bound to `0.0.0.0:4318`. Health reports `sampleMode:true`, `externalModelEnabled:false`, `single-process-local-files`. This proves sandbox-local health only; public gateway reachability and live Preview were not verified.

## Honest v0.1 benchmark result

Committed machine result: `experiments/lesson-benchmark-v0.1.results.json`. Fifty fixed synthetic questions, Grade 7/8 each 25. References are independently encoded from production validation and raw fixture outputs, but not externally peer-reviewed. Automated harness approvals are not teacher review.

| Arm | Count | Raw errors | Intercepted | Correct but blocked | Answer Unverified | Curriculum Unverified | Exported | Wrong exports |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hand-encoded raw fixtures | 50 | 0 | 15 | 15 | 15 | 1 | 35 | 0 |
| Controlled wrong answers | 10 | 10 | 10 | 0 | 0 | 0 | 0 | 0 |

One outside-whitelist curriculum probe is deliberately included; counts can overlap. Unsupported correct questions include no/infinite solutions, powers, roots, functions and systems. Those 15 blocks are a real limitation, not hidden as successful coverage. Saved run timings: total `109.650251 ms`, export `88.21310899999999 ms`, checks `3.2765319999999747 ms`; environment-dependent observations, not a latency SLA. The benchmark's actual export has 19 slides and inspected XML. Natural model errors remain `{evaluated:false,count:null,reason:"No real model used"}`; no model accuracy/cost/free-quota claim is made.

## Compatibility evidence and residual release gates

See `PPTX-COMPATIBILITY.md`. LibreOffice 7.3.7.2 actually converted English/Chinese long-text/table stress decks to 24/20-page PDFs, matching slide counts. Covers and first mapping-continuation pages were visually smoke-checked; explicit long-cell split warnings and the LibreOffice Java warning were retained. PowerPoint/WPS open/edit/save, LibreOffice interactive resave, every page's typography and final printing are pending.

Before a public deployment or formal release:

1. Verify Docker build, non-root volume writes, container health and persistence after restart on an actual Docker host.
2. Review HTTPS/reverse-proxy secure-cookie behavior and public administrative access; do not use multiple workers/replicas against these JSON files. Admission counters are requests, never monetary/token ceilings.
3. Independently confirm source licensing/attribution and teaching alignment. Preserve supplied `not_verified`; `8.F.B.5` ends in `Geometry 8.G` and needs source review, not silent editing. No per-standard pages were used in this batch.
4. Peer-review the synthetic benchmark references and address or accept the 15 unsupported correct-answer blocks before broader mathematics coverage claims.
5. Complete PowerPoint/WPS/all-page/font/print checks and actual teacher approval. No screenshot or harness approval substitutes for those checks.
6. Validate actual phone/Preview gateway reachability separately. No deployed service, PR, tag, merge or formal RC release is claimed here.

Source evidence SHA256: supplied CCSS file `cfafa962088a3774207a5be6bfa7c869286a126d2dcab87233d146f685c30f5a`; 50-question corpus `337c44928b2e7464fdda67c8935e088cd5a7945aa1793cf2d176652031f0584e`; raw fixture `fd3f5211083d34aa77af8b6cc1071ecd7c7dd3c7b0e6cd2ac54187124df492af`.
