# Provenance and claims — VeriLesson / EduMind RC1

Updated 2026-12-25. This is an evidence-hardening candidate, not a prize, deployment, submission or educational-effect claim.

## Repository and December module

The existing EduMind learning platform is the predecessor, not a newly invented December product. VeriLesson is the December lesson-review module within that repository: bilingual lesson design, tiered homework, diagnostics, curriculum evidence, deterministic answer checks, teacher review and native PPTX export. Git history actually inspected in this pass records teacher-review/export work on 2026-12-22 (`31e3d68`), CCSS/controlled-test/access/deployment/benchmark hardening on 2026-12-23 (`682928b`, `3463666`, `a85e66c`, `29d5c2d`, `da048a0`, `70ea17a`), and the sample judge workflow on 2026-12-24 (`240c341`). These dates are commit metadata, not proof of first invention or competition eligibility.

This pass verified the checked-out HEAD as `240c341232b9a41ab7a7097fdd826716e5f85d65` on `qoder/general-session-dqou4n` before creating `qoder/general-session-r41day`. Neither `main` nor `feat/lesson-copilot` was a work/publication destination. The RC1 change is reproducibility scripts, boundary tests, two narrowly scoped fixes and honest documentation/evidence; no new teaching or public-live-model feature was added. Final publication identity belongs in the final delivery record, not an invented self-referential commit hash.

## Competition context — declared intent versus verified facts

The owner requests concurrent participation in a Hong Kong competition while preparing VeriLesson for judge review. That is **owner-declared participation intent**, not independently verified registration, submission, acceptance or an award. The exact Hong Kong event name, organizer, track, deadlines, team eligibility and rules for entering the same/predecessor work in multiple events are **Pending**. No event name, private link, submission receipt or official permission is invented here; no external submission was performed.

**Best Youth** is an intended category/positioning to assess, **not a won award or confirmed eligible track**. Official category availability, age cutoff, team-age rules, jurisdiction, December-new-module qualification and whether inherited EduMind code is eligible are **Pending**. No ages or identities were supplied or inferred. Do not claim a win or eligibility until supported by organizer rules and the owner's actual qualifying evidence.

## Model, data and approvals

The judge service is explicitly Sample Mode. Existing optional design/homework model generators are only exercised by a separate local evidence harness; diagnostics always use offline templates. This sandbox has no configured `LLM_API_KEY`, `LLM_API_URL` or `LLM_MODEL`: **real external model Not run**. HTTP envelope tests use loopback transport fixtures and clearly say NOT real model. Their `live` code-path labels are implementation tests, not external-provider evidence.

All newly generated lesson, stress and benchmark data in this pass are deterministic synthetic fixtures. Automated harness actions exercise the same approval/export checks but are **not human teacher approval**. No student data, interviews, customer identities, private links or real keys were collected or committed. Runtime signing state/reviewer grants are excluded from the evidence archive. Local `.env.local` and generated `output/` remain Git-ignored; nested `.env` files are excluded from Docker context.

The US Common Core evidence remains the inherited **17-clause whitelist** without quotation edits. Its source-verification metadata was supplied previously; this pass did not independently re-fetch the standards. Unknown/mixed IDs remain Unverified. Preserve the existing `not_verified` items and the recorded `8.F.B.5` trailing-heading concern. Licence/attribution, comprehensive alignment and external peer review remain Pending.

## Commercial and evaluation claims

**Pricing is hypothesis only.** No validated price point, willingness-to-pay, paid trial, revenue, recurring revenue, profit, conversion, market size or customer count is asserted. There are no fabricated testimonials, user interviews, school pilots or learning gains. Any future pricing slide must label figures as assumptions and separate them from observed data; no new numerical pricing assumptions are introduced here.

The natural real-model 50-question benchmark is **Planned**, not completed. The separate rerun of 50 hand-encoded raw fixtures and 10 controlled-injection variants tests engineering gates only; its results are not natural model accuracy/error rates. References need independent peer review. PowerPoint/WPS actual-device checks, real teacher approval, public deployment and competition eligibility are Pending.

Historical test counts in existing RC1 documents are inherited records, not this pass's results. Use `experiments/rc1-evidence/REPORT.md` and `verification.json` for current executed checks and limitations.
