# VeriLesson RC1 candidate — deployment checklist

This is the isolated VeriLesson service, **not** the main EduMind/MySQL deployment in `DEPLOY.md`. It serves offline synthetic samples only; it does not call an external model, require a model key, or prove educational efficacy. The Node service binds `0.0.0.0:4318`; the supplied Compose configuration publishes only `127.0.0.1:4318` on the host.

**Current public entry: not deployed or verified in this finishing pass.** Do not present a localhost address, sandbox port or repository branch as a working public competition URL. Unchecked boxes are operator release gates, not completed work.

**2026-12-27 submission-readiness:** source HEAD matched `8f7a6d6`, with outcome `qoder/general-session-g171ah`; no teaching/public-live feature was added. The actual detached Node service listened on `0.0.0.0:4318`, then `/health`, `/sample` HTML and `lesson:health` were independently checked. Chromium proved fresh sample → Approve E1 → Export in two clicks, native approved-only output and persisted approval after reload. Regression tests hold the sample API pending to check the shell remains visible, and abort it to check explicit failure/recovery. **These are local observations, not a hosted cold-start guarantee or judge-phone/Preview check.** Docker remains unavailable: the existing target/health/non-root/loopback/persistent-volume contracts passed static tests only; image/container/volume/restart still Pending. Keys are excluded from Git/Docker; E2E uses fresh ignored per-attempt directories and never enables live calls in the judge service. See `../experiments/rc1-evidence/REPORT.md` and `../PROVENANCE.md`. No registration, payment, card binding or external submission occurred.

## Local/operator startup

From the repository root, with Node.js 22+:

```bash
npm ci
npm run lesson:review
```

No root `.env`, database or model credentials are needed. Local entries are `http://localhost:4318/` (one-click **Sample Mode — Load demo lesson**), `/sample` (auto-load for a new session) and `/health`. Reopening `/sample` retains the saved review; the button explicitly creates a fresh sample with no approvals.

For Docker hosts, use the dedicated target:

```bash
docker compose -f deploy/lesson-review.compose.yml up --build -d
docker compose -f deploy/lesson-review.compose.yml ps
curl --fail --show-error --silent http://127.0.0.1:4318/health
```

Docker is unavailable in this finishing sandbox: these container commands are instructions, not executed evidence. Do not substitute the main EduMind Compose file or expose the Node port directly to the internet.

## Public entry and HTTPS — required before sharing

- [ ] Record the exact deployed commit, operator, deployment date, public origin and judge entry path `/sample`. Supply only an origin actually tested; no placeholder domain is a deployment.
- [ ] Provision DNS, a valid HTTPS certificate and HTTP-to-HTTPS redirect on an operator-controlled reverse proxy/load balancer. Serve UI and API at the same origin; preserve the public Host and avoid caching session-bound HTML/JSON/PPTX.
- [ ] Keep upstream port 4318 private/loopback; restrict firewall and administrative access. Run **one Node process / one replica** against the data directory. This is not a horizontally scalable store.
- [ ] Review proxy cookie handling before enabling reviewer access. The current server adds `Secure` only for directly encrypted sockets, not from `X-Forwarded-Proto`. With ordinary TLS termination, Secure-cookie behavior needs an explicitly reviewed proxy policy or implementation change and real browser verification; HTTPS alone does not prove this gate passed. Never trust arbitrary client-forwarded headers as a shortcut.
- [ ] From a network outside the host, verify HTTPS `/health` identifies `VeriLesson`, `RC1-candidate`, `sampleMode: true`, `externalModelEnabled: false` and `single-process-local-files`. Verify `/sample` actually loads a lesson, not just an HTTP 200 page.
- [ ] In the judge's browser, test approval, reload, read-only report and approved-only PPTX download, with no mixed content or external model requests. Test a separate public session cannot read/edit/export the first session's lesson.

## Authentication and limits — implemented boundary, not full accounts

Public access needs no login. A server-signed **HttpOnly, SameSite=Strict** public cookie owns its lessons. Reviewers may exchange a server-issued random credential for a separate HttpOnly, SameSite=Strict cookie. The server checks expiry/revocation on protected requests; other owners receive 404. This is session ownership plus reviewer grants, **not** verified identity, role-based school accounts or a production authentication certification.

A trusted local operator can use the same `VERILESSON_REVIEW_DIR` as the running process:

```bash
npm run lesson:access -- issue 3600 10
npm run lesson:access -- revoke <grant-id>
```

Issuance prints a one-time **secret credential**. Share privately; never place it in a URL, public entry instructions, Git, screenshots or evidence logs. The grant ID is not the credential. There is no public grant-issuance API. Coordinate operator writes; the JSON files are not a concurrent multi-admin database.

Default limits (configuration values, not measured performance):

| Control | Default and meaning |
| --- | --- |
| Lifetime public/reviewer/global pools | 20 / 80 / 100 generation **admissions**; persisted across restarts |
| Each reviewer grant | Operator-set budget; validity at most 24 hours |
| API requests per window | 120 per public socket peer or reviewer grant; 600 globally per 60 seconds |
| Explicit Sample Mode | No generation admission consumed; still subject to API rate limits |

Every generation remains offline Sample Mode even when admitted. Budget exhaustion returns a labelled sample reason, **not a live provider fallback**. Rate exhaustion returns 429 and `Retry-After`; the sample page does not bypass that limit. Public rate limiting keys off the socket peer, not forwarded IPs: users behind one proxy share its public-peer limit. Counters are not money, tokens, costs or provider free quotas.

- [ ] Review limits for expected judge traffic without claiming load-test results. Confirm actual proxy peer behavior and handle 429 honestly.
- [ ] Issue least-duration/budget reviewer grants privately; test expiry, immediate revocation and public/reviewer separation on the deployed origin.
- [ ] Confirm Secure, HttpOnly and SameSite attributes in the deployed browser for both cookies, no credential leakage in logs, and same-origin writes. Audit the inline-script CSP and proxy headers; no penetration-test claim is made.

## Persistence, exports and operations

- [ ] Confirm non-root/read-only container startup, health and writes to the named `lesson_review_data` volume on a real Docker host. The supplied service drops capabilities and uses `no-new-privileges`; this configuration is not a completed container security audit.
- [ ] Retain `output/verilesson/reviews` (or the configured directory), including ownership signing state, grants, usage counters and lesson review history. Test normal restart preserves ownership, approvals, revocation and budgets. Do not delete storage or use `down -v` to bypass counters.
- [ ] Set retention, restricted file/backup access, disk monitoring and a recovery/rollback procedure. Backups contain sensitive signing state/grants and lesson data: do not publish them as competition evidence.
- [ ] Verify a fresh sample has zero eligible items until explicit approval. Edit an answer to a wrong value and confirm interception; test Controlled Test Case blocks the entire export even after repair. Never use auto-approval to make a demo appear successful.
- [ ] Review PPTX in the actual target editor and fonts, including Chinese, pagination and printing. Automated download/XML tests are not PowerPoint/WPS edit/save validation.

## Honest unverified list

This finishing pass does **not** verify a public URL, DNS/TLS/proxy deployment, Secure cookies behind TLS termination, actual judge phone/network, Docker image/container/volume behavior, production load/capacity, multi-replica persistence, a security audit, disaster recovery or long-term availability. There is no measured three-minute setup guarantee; dependency installation depends on the host and registry access.

No live external model was used. Existing benchmark data are synthetic fixtures, not natural model-error rates, real users or educational outcomes. Mathematical verification remains limited to supported deterministic templates/linear equations; broader questions can be Unverified. Curriculum evidence uses supplied source text, not a fresh external source/licensing or comprehensive teaching-alignment review. Benchmark references still need external peer review. PowerPoint/WPS editing, complete typography/font/print checks and actual teacher review remain unverified. Historical LibreOffice evidence is documented separately, not rerun here.

See `../server/lesson-copilot/RC1.md` and `../server/lesson-copilot/PPTX-COMPATIBILITY.md` for historical evidence and boundaries. Passing repository tests/build is local implementation evidence, **not deployment, merge or a formal release**.
