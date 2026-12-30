# M<n> — MVP Release Gate

**Outcome:** The complete MVP works like the user will use it, and the user accepts it.
**Depends on:** <all MVP milestones>
**Review:** <written by the documenter after approval: APPROVED — date>

No feature leaves. Each leaf records its results in `.tmp/M<n>/results.md` (one line per check: check, result, date, files it covers). A failing check becomes an S fix leaf in this milestone (`M<n>.F1`, `M<n>.F2`, …) added by the documenter; after the fix, re-run only that check and checks covering the changed files.

<Keep only the leaves and criteria the project can have. Without an app, M<n>.1 and M<n>.2 become one leaf: produce every MVP result once from the real project files and check it as `AGENTS.md` → Testing says.>

---

### M<n>.1 — Full suite, coverage and build

- **Size:** S
- **Acceptance criteria:**
  - [ ] Full suite passes (quarantined tests listed separately)
  - [ ] Overall coverage of application code >= 75%
  - [ ] Clean production build

### M<n>.2 — Run the whole MVP like the user

- **Size:** S
- **Acceptance criteria:**
  - [ ] Fresh start with the README's commands, dev and built mode, opened at the LAN address (Test instance data and port)
  - [ ] The MVP flow end to end: <the spec's main user flow, step by step>
  - [ ] Saved data survives a restart: <what to create, restart, reopen>
  - [ ] Browser checks at <viewports from AGENTS.md>: <pages>

### M<n>.3 — Live smoke checks

- **Size:** S
- **Acceptance criteria:**
  - [ ] One live run per MVP feature that uses an external service: <feature → service>
  - A service that's down is "not run", not a failure, unless the user says otherwise.

### M<n>.4 — Prompt checks and content review

- **Size:** S
- <Only if the app calls a model; otherwise delete this leaf.>
- **Acceptance criteria:**
  - [ ] Prompt checks for every AI task against the live model: `npx tsx scripts/llm-prompt-check.ts --all --out .tmp/M<n>` (tasks: <task list>)
  - [ ] Each sample in `.tmp/M<n>/samples/` (plus the final assembled output) reviewed against the llm-module skill's `references/llm.md` rule 10
  - [ ] `src/lib/llm/` matches its `MANIFEST.json` from the llm-module skill (no project edits; the audit checks it)

### M<n>.5 — Quarantine and known issues

- **Size:** S
- **Acceptance criteria:**
  - [ ] Every quarantined test fixed, or listed for the user's acceptance
  - [ ] Known Issues in `current_task.md` that block release are fixed or listed for the user

### M<n>.U — User acceptance

- The orchestrator asks the user one question: accept the MVP, or name what must change. Changes become S fix leaves or a change request.
- No commit, tag, push or deploy without explicit approval.
- After acceptance: the developer deletes this milestone's `.tmp/` content; the documenter closes the milestone; the auditor runs.
