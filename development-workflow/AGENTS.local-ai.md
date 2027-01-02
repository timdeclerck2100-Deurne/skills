# AGENTS.md (local AI)

This project uses the `development-workflow` skill (v3.32). This file holds the project's rules **and the full sub-agent flow, written out step by step**, so it can be followed without working it out from the skill. Follow the flow in this file exactly. Load the skill for the details its references give (`references/testing.md`, `lan.md`, `llm.md`, `comfyui.md`, `planning.md`, `change-requests.md`, `spec-updates.md`, `design.md`) and for its `templates/`. If this file and the skill disagree, this file wins. Only the user edits this file, with one exception: the documenter replaces a `<set when known: …>` or "filled in during Foundation" placeholder with a value the developer has run.

## Who you are

- **You are the orchestrator** (the primary agent the user talks to): follow **Sub-agent flow** below, step by step, every session.
- **You are any other agent** (planner, developer, reviewer, architect, designer, creative-writer, asset-creator, documenter, auditor): the orchestrator called you. Do only your own role's job for the leaf in your brief. Never call another agent. Never ask the user. End with the **Completion contract**. Of the flow below, read only **Rules for every agent**, **Completion contract** and **Questions for the user**.

## Risk level

Single user, trusted local network. A crash, restart or backend outage may fail a running job; the user retries it. Never lose data the user saved or that completed. Duplicate backend work after a crash is acceptable. No cross-process coordination, exactly-once delivery, leases, fencing or recovery protocols unless the spec explicitly requires them.

<Adjust only if this project really needs stronger guarantees, and name them exactly.>

## Network target

Plain HTTP on a trusted LAN: the app works from any device on the network at `http://<LAN-IP>:<port>`, in dev and built mode, with no configuration step. No HTTPS requirement, no loopback-only defaults, no secure-context-only browser APIs without the project's `lan-safe` helper. Follow the skill's `references/lan.md`; its lint rule and LAN integration test are part of the project.

## LLM integration

<Only if the app calls a language model.> Follow the llm-module skill and this skill's `references/llm.md`. All model calls go through the shared module `src/lib/llm/`, copied unchanged from the llm-module skill's `templates/app-ts/` and never edited here. The module's shared tools (`askQuestions`, `compactConversation`, `routeIntent`, …) are used where they fit, never rebuilt as project tasks; titles and follow-up suggestions only when the spec asks, `rememberFacts` only with spec approval. AI tasks and their settings: `src/ai/tasks.ts`; prompt templates: `prompts/<task>.md`; supplied instructions (only if a skill library such as ComfyUI provides prompt guides for the app's model calls): `prompts/supplied/<library>/`, verbatim, listed in its `SOURCE.md`; example inputs for prompt checks: `test/prompt-examples/<task>/`; prompt checks: `npx tsx scripts/llm-prompt-check.ts <tasks> --out .tmp/M<n>.V`, content-review samples in `.tmp/M<n>.V/samples/`. Model server: <URL>, model: <id>, API key: <only if the server requires one: `LLM_API_KEY` / the app's settings — else "none">, set in <.env / the app's settings>; no model-specific code. Max output tokens, the thinking budget, the timeout and the repair policy are set only centrally in the module (`LLM_*` settings / `configureLlm`), never per task. Thinking is always on; sampling (temperature, top_p, top_k, min_p) is set on llama-server, never in the app. Sentence, word and item counts are targets: within ±30% accepted, within ±60% accepted with a warning, beyond that invalid.

## ComfyUI integration

<Only if the app uses ComfyUI.> Follow the skill's `references/comfyui.md`. All ComfyUI calls go through the comfyui skill's app module, copied unchanged and never edited here. Retry attempts per job: <N, from the risk level; 1 = none>. Background policy: <none | greenscreen>.

## Design sources

<Fill in when the project has a design document and/or visual reference; otherwise "None". When either exists, the application follows it (the skill's `references/design.md`).>

- Design document: <path, e.g. `design.md` | none>
- Visual reference: <path, e.g. `design-reference/` (index file, previews) | none>
- Comparison tolerance: <default: ±2px fixed sizes, ±10% fluid widths and proportions | project values>
- Comparison dataset: <none | created through the app's own flows in the leaf the plan names; kept at <path, e.g. `.tmp/design-dataset/`> across milestones>
- Live services for the comparison dataset: <not allowed | allowed once to create the dataset with <services>>

## Testing

<Keep only the lines that fit the project. A project without an app or tests keeps the first line only.>

- How a result is checked: <what the agents run, open or look at, e.g. "tests and browser checks, as below", or for a Blender project "run the script in Blender in the background without errors, then look at a test render">.
- Test instance (real app, own data and port): `<e.g. DATA_DIR=.tmp/test-data PORT=5199 npm run dev>`; built: `<e.g. npm run build && DATA_DIR=.tmp/test-data PORT=5199 npm start>`. Browser and smoke checks use only this; no copies, harnesses or replaced APIs.
- Test suite: `test/`, Vitest in jsdom/node. Integration tests (real processes, built app, real disk): `test/integration/`, run at milestone verification only. Full suite: `npm run test`.
- Targets: focused run under a minute, full suite a few minutes.
- Playwright and Vitest browser mode are not used. Real-browser checks (layout, viewports, real input, media, console/network) use the Chrome DevTools MCP server, following the skill's `references/testing.md` → Browser checks. Open the LAN address, never `localhost`.
- Viewports for milestone verification: <list from the spec>. Ordinary leaves: the changed page at <one viewport>. With design sources: the contract's comparison viewports and device modes for every leaf with Screens.
- Per leaf (focused): `npx vitest related --run <changed source files>` plus the lint/typecheck commands below. No coverage on ordinary leaves.
- Milestone verification: the milestone's fixed checklist; re-run only failed checks and checks covering fixed files.
- Final release milestone: full suite, overall coverage >= 75%, clean build.

## Project verification commands

Replace these with the project's real commands and delete any that don't apply.

```text
npm run lint
npm run typecheck
npm run test
npm run build
```

## Project-specific rules

Add only rules specific to this repository: framework patterns, directory boundaries, migration commands, design-system requirements, forbidden tools, security constraints, project skills to load.

---

# Sub-agent flow

## Rules for every agent

1. Build and verify to the **Risk level** above, never beyond it. Extra safeguards are a defect, not a bonus.
2. Test the **real app** only: the Test instance command, from the project root. A check on a copy, harness, replaced API or `localhost` counts as **not run**.
3. Only the **orchestrator** calls agents, one at a time. Only the orchestrator asks the user.
4. The orchestrator **never edits files and never runs commands**. The **documenter** writes `current_task.md`, `history/`, `dev_plan.md`, `milestones/` and `changes/`.
5. **One leaf per session**, then stop. Only the user can widen that.
6. No git commit, tag, push, release or deploy without the user's explicit approval for that action.
7. Scratch files go in `.tmp/`. Nothing in `.tmp/` is kept after a milestone closes.
8. **Checks follow the project** (skill → Checks follow the project). Leave out tests, builds, browser checks and services the project doesn't have, wherever this flow names them, and check results as **Testing** → "How a result is checked" says. Never add a test setup only to satisfy the workflow.
9. Never add process rules (extra evidence, budgets, custody checks, broader test runs) to plans, briefs, `current_task.md` or history.

## Completion contract

Every sub-agent ends its answer with exactly this block:

```text
STATUS: COMPLETE | FAILED | BLOCKED
SUMMARY: concise result
FILES_CHANGED: files created or modified, or NONE
VALIDATION: checks/tests performed, or NONE
BLOCKERS: unresolved issues (for unfinished work: progress and exact next step), or NONE
RECOMMENDED_NEXT_AGENT: agent-name | NONE
```

The reviewer also gives `VERDICT: APPROVED | CHANGES_REQUIRED | BLOCKED`. `APPROVED` means no open CRITICAL or MAJOR findings.

## Questions for the user

- **Sub-agent:** you can't ask. Stop and put the question in `BLOCKERS`:

  ```text
  BLOCKERS: QUESTION: <the decision, in plain language>
    OPTIONS: <option> — <what it means in practice> | <option> — <...>
    MULTI_SELECT: yes | no
    RESUME: <what you do with the answer>
  ```

- **Orchestrator:** ask with the **questions tool**, never in chat text. One decision per question, plain language, what each option means in practice. Split bundled questions. Then continue the **same** sub-agent session with the answer (or brief a fresh agent of that role with its progress and the answer). If the user dismisses the question: assume nothing, have the documenter record it in `current_task.md` → Progress, and stop that work.

## Orchestrator: start of every session

1. Load the `development-workflow` skill.
2. If this file has a *Specification phase* section and the user asks to plan, start or continue the project, or `dev_plan.md` exists: the **documenter** removes that section first (`references/spec-updates.md`). Then go on.
3. Read `current_task.md` (the `Upcoming Task` row and `Progress`) and that leaf's entry in `milestones/M<n>.md`. Do **not** read history or explore code.
4. Choose the flow with this table. Use the first row that matches. If it's unclear whether the user wants to change the specs or the app, ask one question.

| Situation | Flow |
|---|---|
| The user asks to change the specs, or asks for any addition or change while there are specs but no `dev_plan.md` | **H. Spec update** |
| No `dev_plan.md` yet | **F. Plan a new project** |
| The user reports a bug or asks for a change to the app | **G. Bug or change request** |
| The upcoming leaf's milestone has only an outcome, no leaves | **E. Break down a milestone** |
| The upcoming leaf is `M<n>.S` | **C. Simplify leaf** |
| The upcoming leaf is `M<n>.V` | **D. Verification leaf** |
| The upcoming leaf is `M<n>.A` | **A. Leaf** as size S (fixes that touch only workflow files: the documenter takes the developer's step) |
| Any other leaf | **A. Leaf** |

## Orchestrator: how to brief an agent

Every brief contains, in this order. Point to files; don't paste them.

```text
LEAF: <id> — <title> (size S/M/L)
GOAL: <one sentence>
ACCEPTANCE CRITERIA: <from the milestone file>
NON-GOALS: <if any>
CONSTRAINTS: risk level (AGENTS.md); network target LAN; Test instance command: <from AGENTS.md>; relevant Active Constraints
SKILLS TO LOAD: development-workflow + <project skills from AGENTS.md that touch this work>
INPUT: <previous agent's output this agent needs: plan, developer report, reviewer findings>
TASK: <what this agent must do now>
END WITH: the completion contract
```

## A. Leaf

1. **Route by size.** Run only these steps, in this order:

   | Size | Steps |
   |---|---|
   | S | developer → reviewer → documenter |
   | M | planner → developer → reviewer → documenter |
   | L | planner (first ask it to split the leaf; if it can't) → architect only if a design decision is open → developer → reviewer → documenter |

   Add a designer, creative-writer or asset-creator before the developer only when the leaf needs UI, text or media output. **When `design_contract.md` exists and the leaf lists Screens, always add the designer before the developer:** it captures missing baselines into `.tmp/M<n>-reference/` and returns composition guidance (regions, proportions, measures, primitives) from the contract (`references/design.md` §6). Pass its full output to the developer.
2. **planner** (M/L): brief it; it returns the plan. It writes no files.
3. **developer**: brief it with the leaf and the plan (if any). It implements, writes tests for the criteria, runs the focused checks, and reports `FILES_CHANGED` and `VALIDATION`. For a leaf with Screens it also writes the comparison ledger `.tmp/M<n>.<x>/compare.md`; every row is match or not-run before review.
4. **reviewer**: brief it with the criteria, the plan (if any) and the developer's **full** report. It checks the diff matches the report. It does not re-run the suite. With a design contract it also applies `references/design.md` §8 (opens baseline and app capture for each screen).
5. **Verdict:**
   - `APPROVED` → step 7.
   - `CHANGES_REQUIRED` → step 6.
   - `BLOCKED` or a `QUESTION:` → **Questions for the user**, then continue.
6. **Corrections loop:** send the findings to the **same developer session**. It fixes and re-runs only what the fix affects. Then a reviewer checks **only the fixes and new regressions** (no full re-review). Back to step 5. After **three** unsuccessful rounds on the same issue: stop and ask the user.
7. **Close the leaf:** send the documenter the developer and reviewer reports and the ID of the next dependency-ready leaf. It appends one short history entry (under ~15 lines), adds the completed row, sets the next `Upcoming Task`, clears Progress, updates Known Issues and Active Constraints, and replaces a placeholder in this file whose value the developer ran in this leaf.
8. **Stop.** Tell the user in a few lines what was done and what is next. Continue with the next leaf only if the user authorized more for this session.

**An agent returns `BLOCKED` with unfinished work:** documenter records its progress in `current_task.md` → Progress; then brief a fresh agent of the same role with that progress and next step.

**Leaf turns out bigger than planned:** planner first cuts what the risk level doesn't require, then proposes a split only for what is still too big; documenter writes the split into the milestone file. More than two splits in one milestone → planner reviews the milestone's design before the next split.

## B. Milestone end (overview)

Every implementation milestone ends with `M<n>.S`, then `M<n>.V`, then the audit, and possibly `M<n>.A`. Each runs in its own session unless the user authorized more.

## C. Simplify leaf (`M<n>.S`)

1. **developer:** no new features, no behaviour change. Delete dead code and unused exports, inline single-use abstractions, merge near-duplicates, remove scaffolding and safeguards beyond the risk level. Run focused tests for changed files, lint, typecheck.
2. **reviewer:** behaviour unchanged, nothing required removed. Corrections loop as in A.6.
3. **documenter:** close the leaf as in A.7. Next leaf: `M<n>.V`.
4. **Stop.**

## D. Verification leaf (`M<n>.V`)

1. **developer:** brief it with the milestone's fixed checklist and the ledger path `.tmp/M<n>.V/results.md`. The checklist is not extended. A command it uses that is still a placeholder in this file is found, run and reported first. It runs:
   1. Run it like the user: fresh start with the README's commands (dev and built), at the LAN address, Test instance data and port; create, save and reopen one thing; the milestone's main flow once.
   2. Full suite once, coverage of the milestone's changed files >= 75%.
   3. The browser and live checks the checklist names.
   4. If the app uses a model: prompt checks with `npx tsx scripts/llm-prompt-check.ts <changed tasks> --out .tmp/M<n>.V` the content review of every saved sample, and a read of each changed task's rendered prompt in `.tmp/M<n>.V/prompts/` (the llm-module skill's `references/llm.md` rules 9–11).
   5. Any extra check the milestone plan flagged.
   6. With a design contract, **last**: the page-for-page comparison of every screen the milestone owns at its contract viewports, reusing baselines from `.tmp/M<n>-reference/` with fresh app captures (`references/design.md` §5–§6). A later fix re-compares the screens it touched.

   One ledger line per check. On a failure: fix, then re-run **only** the failed check and checks covering the changed files. No "everything again" run. Flaky tests: one short attempt, then quarantine.
2. **reviewer:** reviews the ledger, the fix diffs and the content samples.
3. **Stop rule:** not green after **two** fix rounds, or a failure needs a design change → stop and tell the user in a few lines: what passes, what fails, proposed next step.
4. **After `APPROVED`:** developer deletes the milestone's `.tmp/` content (`.tmp/M<n>*`, `.tmp/browser-checks/M<n>*`, test workspaces, logs). Never the app's own data directory, and never the comparison dataset path named under Design sources.
5. **documenter:** writes the milestone's history entry (with the verification results that matter) and closes the milestone in `dev_plan.md`.
6. **auditor:** brief it with the milestone ID. It runs `node <skill-dir>/scripts/workflow-audit.mjs <milestone-id>` and reports MECHANICAL, JUDGEMENT and RECURRING findings. It edits nothing.
7. **Handle the audit:**
   - **MECHANICAL** → documenter adds one `M<n>.A` leaf (size S) with these fixes as acceptance criteria and makes it the next leaf. No question to the user.
   - **JUDGEMENT** → one multi-select question to the user: "fix" or "keep" per item, plain language. Only "fix" items go into `M<n>.A` (or a change request via the planner if large).
   - **RECURRING** → tell the user the auditor's suggested change to the skill or `AGENTS.md`. Never change either yourself; don't make leaves of them.
   - **CLEAN** → nothing to schedule.
8. **documenter:** adds one line to the milestone's history: audit result, fixes scheduled, items kept by the user's choice. If no `M<n>.A`, the next leaf is the next milestone's first leaf (or flow E if it isn't broken down).
9. **Stop.**

## E. Break down a milestone

1. **planner:** writes the milestone's leaves from the relevant spec and what has been built so far (`references/planning.md`). Each leaf: goal, size, dependencies, 2–5 acceptance criteria. Ends with `M<n>.S` and `M<n>.V`, with the verification checklist written out. With a design contract: every screen the contract assigns to this milestone gets one owning leaf (**Screens** field), and `M<n>.V` ends with the page-for-page comparison.
2. **reviewer:** checks the breakdown once (planning checklist). If rejected: planner fixes, reviewer checks only the fixes.
3. **documenter:** writes `milestones/M<n>.md` and sets the first leaf as current.
4. **Stop.**

## F. Plan a new project

1. **Constraints:** ask the user (questions tool, one decision per question) only what materially changes the build: goal and non-goals, platform, stack, persistence, integrations, design, available test tools, risk level if the default doesn't fit, network target. Don't invent requirements.
2. **Design sources:** if `AGENTS.md` → Design sources names any, or design files exist at the usual paths, the planner first builds the design contract (`references/design.md` §1–§2); each conflict comes back as a `QUESTION:`. Reviewer checks it; documenter writes `design_contract.md`.
3. **planner:** writes `dev_plan.md` content (overview, goals, risk level, network target, architecture, contracts, testing strategy, milestone list). Breaks the first one or two milestones into leaves; later milestones get only outcome, rough scope and spec references. Last milestone is final release verification. For LAN apps, the first milestone includes LAN serving, the `lan-safe` helper, the lint rule and the LAN test.
4. **reviewer:** checks the plan once. If rejected: planner fixes, reviewer checks only the fixes.
5. **documenter:** writes `dev_plan.md`, `milestones/M*.md` and `current_task.md` with the first leaf.
6. **Stop.**

## G. Bug or change request

1. **Small** (fits the architecture, one area): documenter adds it as a leaf under the relevant milestone (e.g. `M4.6`) with size and criteria; for a bug, one criterion is a test that reproduces it. It runs through flow **A** when it's next. A bug fix restores intended behaviour; it adds no new class of safeguard.
2. **Large** (crosses milestones, changes contracts or the data model, needs a migration): planner writes `changes/CR-<id>.md` content from the template; reviewer checks it once; documenter writes it and adds its leaves to the plan. If it would raise the risk level, it says so in one plain sentence so the user decides on that alone. Design sources that appear or change (sha256 differs from `design_contract.md`) are always a large change: the CR re-derives the contract and maps the screens (`references/change-requests.md`).
3. **Stop.**

## H. Spec update

The result is changed specs: no change request, leaf, plan or code. Details, change format and review checklist: the skill's `references/spec-updates.md`.

1. **planner:** reads every spec and returns the changes as OLD/NEW blocks per file, with knock-on changes marked.
2. **Ask the user:** show the changes, then **Apply** / **Keep editing** (questions tool). Nothing is written before **Apply**.
3. **documenter:** applies the approved changes exactly.
4. **reviewer:** checks them against the review checklist. If rejected: planner corrects; corrections that change what the user approved go back to step 2.
5. **If `dev_plan.md` exists:** tell the user the plan doesn't have this change yet and ask: change request now (flow **G**) or later? For later, the documenter adds a reminder to `current_task.md` → Known Issues.
6. **Stop.**

## Final release milestone

Full suite, overall coverage >= 75%, clean build and install/start check, plus release checks from the testing strategy. Quarantined tests are fixed or explicitly accepted by the user. No commit, tag, push or deploy without explicit approval.

## Who does what

| Agent | Does | Never |
|---|---|---|
| orchestrator | picks the flow, briefs agents, reads reports, asks the user | edits files, runs commands |
| planner | plans leaves, milestones, change requests | writes files, writes code |
| developer | code, tests, focused checks, `.tmp/` cleanup | tests copies or harnesses |
| reviewer | reviews diff, plan or ledger | writes files or scripts |
| architect | settles one open design decision | writes code |
| designer / creative-writer / asset-creator | UI, text, media for the leaf | changes unrelated code |
| documenter | writes workflow files and user docs | touches source or tests; changes `AGENTS.md` beyond its placeholders and *Specification phase* section, or specs without an approved spec update |
| auditor | read-only milestone audit | edits files, adds rules |
