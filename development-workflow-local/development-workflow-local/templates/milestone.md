# M<n> — <Milestone Title>

**Outcome:** <What works when this milestone is done.>
**Depends on:** <milestones / decisions>
**Spec sources:** <spec file → section headings this milestone covers>
**Review:** <written by the documenter after approval: APPROVED — date>

---

### M<n>.1 — <Leaf title>

- **Size:** S
- **Depends on:** <leaf IDs or none>
- **Goal:** <one sentence, no "and": the slice that works afterwards>
- **Likely files:** <at most about 5 source files + their tests>
- **Acceptance criteria:**
  - [ ] <observable behaviour>
  - [ ] <observable behaviour>
  - <2–4 criteria in total>
- **Screens:** <only with a design contract: owned screen IDs from `design_contract.md`, the primitives used, other leaves' screens this leaf touches | none>
- **Non-goals:** <only if scope creep is likely>
- **Extra verification:** <only if beyond focused tests, e.g. browser check (Chrome DevTools MCP): flow + viewports>
- **Notes:** <a decision already made or a pattern to follow, if any>

### M<n>.2 — <Leaf title>

<same fields; at most about 12 implementation leaves per milestone>

---

### M<n>.S — Simplify (no new features, no behaviour change)

- **Size:** S
- Simplify this milestone's code: dead code, unused exports, single-use abstractions, near-duplicates, leftover scaffolding, safeguards beyond the risk level.
- <Focused tests for changed files, lint, typecheck | the project's own check when it has no tests>

### M<n>.V — Milestone verification (last leaf, no new features)

- **Size:** S
- **Checklist** (fixed; not extended during verification):
  <Keep only the items the project can have. Without an app, the first item is: produce this milestone's result from the real project files and check it as `AGENTS.md` → Testing says.>
  - [ ] Run it like the user: README start commands (dev + built), create/save/reopen, main flow once<, via LAN address if the spec requires it>
  - [ ] Full suite once; coverage of this milestone's changed files >= 75%
  - [ ] Browser checks: <page/flow> at <viewports from AGENTS.md>
  - [ ] Live checks: <feature → one smoke run each | none>
  - [ ] Prompt checks: <`npx tsx scripts/llm-prompt-check.ts <changed tasks> --out .tmp/M<n>.V` | none>
  - [ ] Content review: <each sample in `.tmp/M<n>.V/samples/` reviewed against the llm-module skill's `references/llm.md` rule 10 | none>
  - [ ] Extra checks: <none | list>
  - [ ] Page-for-page comparison (last; only with a design contract): <every screen this milestone owns> at <contract viewports and device modes>; baselines from `.tmp/M<n>-reference/`, fresh app captures (`references/design.md` §5–§6)
- Results ledger: `.tmp/M<n>.V/results.md`. Re-run only failed checks and checks covering fixed files.
- After approval: delete this milestone's `.tmp/` content; close the milestone in `dev_plan.md`; run the milestone audit.

### M<n>.A — Audit fixes (only if the audit found any)

- **Size:** S
- **Acceptance criteria:** <mechanical fixes from the audit, plus judgement items the user marked fix>
